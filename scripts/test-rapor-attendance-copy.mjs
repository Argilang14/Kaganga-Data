import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { createServer } from 'vite';
import { PDFDocument } from 'pdf-lib';

await mkdir('tmp', { recursive: true });
const directory = await mkdtemp(path.resolve('tmp/rapor-attendance-'));
const database = path.join(directory, 'database.sqlite3');
const source = createClient({ url: 'file:data/database.sqlite3' });
try {
	await source.execute({ sql: 'VACUUM INTO ?', args: [database] });
} finally {
	source.close();
}
process.env.DB_URL = `file:${database}`;
const client = createClient({ url: process.env.DB_URL });
const vite = await createServer({
	configFile: false,
	resolve: { alias: { $lib: path.resolve('src/lib') } },
	plugins: [
		{
			name: 'qa-env',
			resolveId(id) {
				if (id === '$env/dynamic/private') return '\0qa-env';
				if (id.startsWith('$app/')) return '\0' + id;
			},
			load(id) {
				if (id === '\0qa-env') return 'export const env = process.env;';
				if (id === '\0$app/navigation')
					return 'export const goto=()=>{}; export const preloadData=()=>{}; export const pushState=()=>{};';
				if (id === '\0$app/server')
					return 'export const getRequestEvent=()=>globalThis.__raporQaEvent;';
			}
		}
	],
	optimizeDeps: { noDiscovery: true, include: [] },
	server: { middlewareMode: true, hmr: false, watch: null },
	appType: 'custom',
	logLevel: 'error'
});
let connection;
let renderer;
try {
	connection = await vite.ssrLoadModule('/src/lib/server/db/index.ts');
	await (
		await vite.ssrLoadModule('/src/lib/server/db/ensure-dorm-evaluation.ts')
	).ensureDormEvaluationSchema();
	const db = connection.default;
	const { tableMurid, tableSekolah, tableAuthUser } = await vite.ssrLoadModule(
		'/src/lib/server/db/schema.ts'
	);
	const { and, eq, isNotNull } = await vite.ssrLoadModule('drizzle-orm');
	const student = await db.query.tableMurid.findFirst({
		where: and(isNotNull(tableMurid.kelasId), eq(tableMurid.id, 591))
	});
	assert(student, 'Requires affected student 591 in the database copy.');
	const sekolah = await db.query.tableSekolah.findFirst({
		where: eq(tableSekolah.id, student.sekolahId),
		with: { alamat: true, kepalaSekolah: true }
	});
	const user = await db.query.tableAuthUser.findFirst({ where: eq(tableAuthUser.type, 'admin') });
	assert(sekolah && user);
	const locals = { sekolah, user };
	globalThis.__raporQaEvent = { locals, route: { id: '/cetak-raport' } };
	const attendance = await vite.ssrLoadModule('/src/lib/server/pdf/attendance-utils.ts');
	const missing = ['ketidakhadiran_harian', 'absensi', 'ketidakhadiran_rapor'];
	// Reproduce an installation that has never initialized the legacy attendance tables.
	for (const table of missing) await client.execute(`DROP TABLE IF EXISTS ${table}`);
	const snapshots = {};
	for (const table of [
		'murid',
		'asesmen_sumatif',
		'asesmen_keasramaan',
		'absensi_harian',
		'absensi_kegiatan'
	]) {
		snapshots[table] = (await client.execute(`SELECT * FROM ${table} ORDER BY id`)).rows;
	}
	const period = {
		id: student.semesterId,
		tanggalMasuk: '2026-11-02',
		tanggalBagiRaport: '2026-11-05'
	};
	const year = Number(
		(
			await client.execute({
				sql: 'SELECT tahun_ajaran_id FROM semester WHERE id=?',
				args: [student.semesterId]
			})
		).rows[0].tahun_ajaran_id
	);
	const counts = await attendance.computeRaporAttendance(sekolah.id, year, student.id, period);
	assert.deepEqual(counts, { sakit: 0, izin: 0, alfa: 4 });
	for (const table of missing)
		assert.equal(
			(
				await client.execute({
					sql: "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
					args: [table]
				})
			).rows.length,
			1
		);
	for (const [date, status] of [
		['2026-11-02', 'sakit'],
		['2026-11-03', 'izin']
	])
		await client.execute({
			sql: 'INSERT INTO ketidakhadiran_harian(murid_id,tanggal,keterangan,created_at) VALUES(?,?,?,?)',
			args: [student.id, date, status, new Date().toISOString()]
		});
	await client.execute({
		sql: 'INSERT INTO absensi(murid_id,waktu,created_at) VALUES(?,?,?)',
		args: [student.id, '2026-11-04T01:00:00.000Z', new Date().toISOString()]
	});
	assert.deepEqual(await attendance.computeRaporAttendance(sekolah.id, year, student.id, period), {
		sakit: 1,
		izin: 1,
		alfa: 1
	});
	await client.execute({
		sql: 'INSERT INTO ketidakhadiran_rapor(murid_id,semester_id,sakit,izin,alfa,created_at) VALUES(?,?,?,?,?,?)',
		args: [student.id, student.semesterId, 7, 0, 2, new Date().toISOString()]
	});
	assert.deepEqual(await attendance.computeRaporAttendance(sekolah.id, year, student.id, period), {
		sakit: 7,
		izin: 0,
		alfa: 2
	});
	const history = (await client.execute('SELECT * FROM ketidakhadiran_harian ORDER BY id')).rows;
	await attendance.computeRaporAttendance(sekolah.id, year, student.id, period);
	assert.deepEqual(
		(await client.execute('SELECT * FROM ketidakhadiran_harian ORDER BY id')).rows,
		history
	);
	const absensi = await vite.ssrLoadModule('/src/routes/(input-nilai)/absen/+page.server.ts');
	const rekap = new FormData();
	for (const [field, value] of Object.entries({
		muridId: student.id,
		kelasId: student.kelasId,
		hadir: 23,
		sakit: 3,
		izin: 0,
		alfa: 4
	})) {
		rekap.set(field, String(value));
	}
	const absenUrl = new URL('http://localhost/absen');
	const saved = await absensi.actions.update({
		locals,
		url: absenUrl,
		request: new Request(absenUrl, { method: 'POST', body: rekap })
	});
	assert.match(saved.message, /berhasil diperbarui/);
	const urls = new URLSearchParams({
		murid_id: String(student.id),
		kelas_id: String(student.kelasId),
		rapor_periode: 'ras'
	});
	const { getRaporPreviewPayload } = await vite.ssrLoadModule(
		'/src/routes/cetak/rapor/preview-data.ts'
	);
	const { raporData } = await getRaporPreviewPayload({
		locals,
		url: new URL(`http://localhost/cetak/rapor.json?${urls}`)
	});
	assert.deepEqual(raporData.ketidakhadiran, { hadir: 23, sakit: 3, izin: 0, tanpaKeterangan: 4 });
	console.log('PASS: academic report reads the counts saved through Absensi Rapor.');
	const hiddenUrl = new URL(`http://localhost/cetak/rapor.json?${urls}&hide_present_row=1`);
	const { raporData: hiddenData } = await getRaporPreviewPayload({ locals, url: hiddenUrl });
	const { renderSRRaporHTML } = await vite.ssrLoadModule('/src/lib/server/pdf/templates/sr.ts');
	const shownHtml = renderSRRaporHTML(raporData);
	const hiddenHtml = renderSRRaporHTML(hiddenData);
	assert.match(shownHtml, /<td class="sr-col-att-type">Hadir<\/td>/);
	assert.doesNotMatch(hiddenHtml, /<td class="sr-col-att-type">Hadir<\/td>/);
	assert.doesNotMatch(shownHtml, /\bIjin\b/);
	for (const label of ['Izin', 'Sakit', 'Alpa']) {
		assert.ok(shownHtml.includes(`<td class="sr-col-att-type">${label}</td>`));
		assert.ok(hiddenHtml.includes(`<td class="sr-col-att-type">${label}</td>`));
	}
	assert.deepEqual(hiddenData.ketidakhadiran, raporData.ketidakhadiran);
	renderer = await vite.ssrLoadModule('/src/lib/server/pdf/pagedpdf.ts');
	const tokenRoute = await vite.ssrLoadModule('/src/routes/api/pdf/token/+server.ts');
	const pdfRoute = await vite.ssrLoadModule('/src/routes/cetak/pdf/[slug]/[token]/+server.ts');
	for (const kind of ['rapor', 'keasramaan']) {
		const route = await vite.ssrLoadModule(`/src/routes/cetak/${kind}.pdf/+server.ts`);
		const response = await route.GET({
			locals,
			url: new URL(`http://127.0.0.1:5173/cetak/${kind}.pdf?${urls}`)
		});
		assert.equal(response.status, 200);
		const bytes = new Uint8Array(await response.arrayBuffer());
		assert.equal(Buffer.from(bytes.subarray(0, 5)).toString(), '%PDF-');
		const pdf = await PDFDocument.load(bytes);
		assert(pdf.getPageCount() > 0);
		await writeFile(path.join(directory, `${kind}.pdf`), bytes);
		console.log(`PASS ${kind}: HTTP 200, valid PDF, ${pdf.getPageCount()} pages.`);
		const tokenResponse = await tokenRoute.POST({
			locals,
			request: new Request('http://localhost/api/pdf/token', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					docType: kind,
					muridId: student.id,
					kelasId: student.kelasId,
					raporPeriode: 'ras',
					parentSignature: 'wali',
					hidePresentRow: kind === 'rapor'
				})
			})
		});
		assert.equal(tokenResponse.status, 200);
		const params = await tokenResponse.json();
		const menuResponse = await pdfRoute.GET({ locals, params });
		assert.equal(menuResponse.status, 200);
		assert.equal(menuResponse.headers.get('Content-Type'), 'application/pdf');
		const menuBytes = new Uint8Array(await menuResponse.arrayBuffer());
		assert.equal(Buffer.from(menuBytes.subarray(0, 5)).toString(), '%PDF-');
		const menuPdf = await PDFDocument.load(menuBytes);
		assert(menuPdf.getPageCount() > 0);
		await writeFile(path.join(directory, `${kind}-menu.pdf`), menuBytes);
		console.log(`PASS menu ${kind}: token and PDF 200, ${menuPdf.getPageCount()} pages.`);
	}
	const bulkRoute = await vite.ssrLoadModule('/src/routes/api/pdf/bulk/+server.ts');
	const bulkResponse = await bulkRoute.POST({
		locals,
		request: new Request('http://localhost/api/pdf/bulk', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				docType: 'rapor',
				muridIds: [student.id],
				kelasId: student.kelasId,
				hidePresentRow: true
			})
		})
	});
	assert.equal(bulkResponse.status, 200);
	const bulkBytes = new Uint8Array(await bulkResponse.arrayBuffer());
	assert((await PDFDocument.load(bulkBytes)).getPageCount() > 0);
	await writeFile(path.join(directory, 'rapor-bulk.pdf'), bulkBytes);
	await writeFile(path.join(directory, 'rapor-sr-shown.pdf'), await renderer.renderPDF(shownHtml));
	for (const [table, rows] of Object.entries(snapshots))
		assert.deepEqual(
			(await client.execute(`SELECT * FROM ${table} ORDER BY id`)).rows,
			rows,
			`${table} unchanged`
		);
	assert.equal((await client.execute('PRAGMA foreign_key_check')).rows.length, 0);
	console.log(
		'PASS: absent tables initialize, attendance and overrides preserved, repeated calls keep data, grades/students/digital attendance unchanged.'
	);

	const {
		tableTahunAjaran,
		tableSemester,
		tableKelas,
		tablePegawai,
		tableMataPelajaran,
		tableTujuanPembelajaran,
		tableAsesmenSumatif,
		tableAsesmenSumatifTujuan
	} = await vite.ssrLoadModule('/src/lib/server/db/schema.ts');
	const [criteriaYear] = await db
		.insert(tableTahunAjaran)
		.values({
			sekolahId: sekolah.id,
			nama: 'QA Kriteria',
			isAktif: true
		})
		.returning();
	const [ganjil, genap] = await db
		.insert(tableSemester)
		.values([
			{ tahunAjaranId: criteriaYear.id, nama: 'Semester Ganjil', tipe: 'ganjil', isAktif: true },
			{ tahunAjaranId: criteriaYear.id, nama: 'Semester Genap', tipe: 'genap' }
		])
		.returning();
	const [teacher] = await db
		.insert(tablePegawai)
		.values({
			sekolahId: sekolah.id,
			nama: 'Guru QA Kriteria',
			nip: 'QA-KRITERIA'
		})
		.returning();
	const common = { sekolahId: sekolah.id, tahunAjaranId: criteriaYear.id };
	const [first, second, nextSemester] = await db
		.insert(tableKelas)
		.values([
			{ ...common, nama: 'Kelas QA 1', semesterId: ganjil.id, waliKelasId: teacher.id },
			{ ...common, nama: 'Kelas QA 2', semesterId: ganjil.id },
			{ ...common, nama: 'Kelas QA 1', semesterId: genap.id }
		])
		.returning();
	const settings = await vite.ssrLoadModule('/src/routes/api/sekolah/rapor-kriteria/+server.ts');
	async function getCriteria(kelasId) {
		return (
			await settings.GET({ locals, url: new URL(`http://localhost?kelas_id=${kelasId}`) })
		).json();
	}
	function saveCriteria(kelasId, body, actor = user) {
		const url = new URL(`http://localhost?kelas_id=${kelasId}`);
		return settings.PUT({
			locals: { sekolah, user: actor },
			url,
			request: new Request(url, { method: 'PUT', body: JSON.stringify(body) })
		});
	}
	const wali = {
		type: 'user',
		permissions: ['cetak_akademik'],
		waliKelasIds: [first.id],
		pegawaiId: teacher.id,
		sekolahId: sekolah.id
	};
	const defaults = (await getCriteria(first.id)).defaults;
	assert.equal((await saveCriteria(first.id, { cukup: 75, baik: 85 }, wali)).status, 200);
	await assert.rejects(() => saveCriteria(second.id, { cukup: 72, baik: 82 }, wali), {
		status: 403
	});
	assert.equal(
		(await saveCriteria(second.id, { cukup: 72, baik: 82 }, { type: 'waka_kurikulum' })).status,
		200
	);
	assert.equal(
		(await saveCriteria(nextSemester.id, { cukup: 74, baik: 84 }, { type: 'kepala_sekolah' }))
			.status,
		200
	);
	await assert.rejects(() => saveCriteria(first.id, { reset: true }, { type: 'operator' }), {
		status: 403
	});
	assert.deepEqual((await getCriteria(first.id)).criteria, { kritCukup: 75, kritBaik: 85 });
	assert.deepEqual((await getCriteria(second.id)).criteria, { kritCukup: 72, kritBaik: 82 });
	assert.deepEqual((await getCriteria(nextSemester.id)).criteria, { kritCukup: 74, kritBaik: 84 });
	await saveCriteria(first.id, { reset: true }, wali);
	assert.deepEqual((await getCriteria(first.id)).criteria, defaults);

	await db
		.update(tableMataPelajaran)
		.set({ kkm: 70 })
		.where(eq(tableMataPelajaran.kelasId, student.kelasId));
	const [subject] = await db
		.insert(tableMataPelajaran)
		.values({
			kelasId: student.kelasId,
			nama: 'Uji Kriteria Rapor',
			jenis: 'wajib',
			kkm: 70
		})
		.returning();
	const [objective] = await db
		.insert(tableTujuanPembelajaran)
		.values({
			mataPelajaranId: subject.id,
			deskripsi: 'menjelaskan materi QA',
			lingkupMateri: 'QA'
		})
		.returning();
	await db.insert(tableAsesmenSumatif).values({
		muridId: student.id,
		mataPelajaranId: subject.id,
		nilaiAkhir: 88,
		nilaiAkhirRts: 88
	});
	await db.insert(tableAsesmenSumatifTujuan).values({
		muridId: student.id,
		mataPelajaranId: subject.id,
		tujuanPembelajaranId: objective.id,
		nilai: 88
	});
	await assert.rejects(() => saveCriteria(student.kelasId, { cukup: 69, baik: 80 }), {
		status: 400
	});
	await assert.rejects(() => saveCriteria(student.kelasId, { cukup: 80, baik: 80 }), {
		status: 400
	});
	for (const [baik, predikat] of [
		[85, 'sangat baik'],
		[95, 'baik']
	]) {
		await saveCriteria(student.kelasId, { cukup: 75, baik });
		for (const periode of ['rts', 'ras']) {
			const url = new URL(`http://localhost/cetak/rapor.json?${urls}&full_tp=desc&krit_baik=100`);
			url.searchParams.set('rapor_periode', periode);
			const { raporData } = await getRaporPreviewPayload({ locals, url });
			const subjectRow = raporData.nilaiIntrakurikuler.find(
				(row) => row.mataPelajaran === subject.nama
			);
			assert.equal(subjectRow.nilaiAkhir, '88');
			assert.match(subjectRow.deskripsi, new RegExp(`penguasaan yang ${predikat} dalam`));
		}
	}
	console.log(
		'PASS: class and semester isolation, school reset, role and KKM validation, and RTS/RAS descriptions.'
	);
	console.log('QA artifacts:', directory);
} finally {
	delete globalThis.__raporQaEvent;
	if (renderer) await (await renderer.getBrowser()).close();
	if (connection) await connection.closeDbClient();
	await vite.close();
	client.close();
}
// The token store owns a server-lifetime cleanup timer; this standalone check is done.
process.exit(0);
