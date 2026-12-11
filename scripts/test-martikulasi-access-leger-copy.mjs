import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { createServer } from 'vite';

await mkdir('tmp', { recursive: true });
const folder = await mkdtemp(path.resolve('tmp/martikulasi-access-leger-'));
const database = path.join(folder, 'database.sqlite3');
const source = createClient({ url: 'file:data/database.sqlite3' });
try {
	await source.execute({ sql: 'VACUUM INTO ?', args: [database] });
} finally {
	source.close();
}
process.env.DB_URL = `file:${database.replaceAll('\\', '/')}`;
let client = createClient({ url: process.env.DB_URL });
const query = async (sql, args = []) => (await client.execute({ sql, args })).rows;
const one = async (sql, args = []) => (await query(sql, args))[0];
const insert = async (table, row) => {
	const { id, ...value } = { created_at: new Date().toISOString(), ...row };
	void id;
	const keys = Object.keys(value);
	return Number(
		(
			await client.execute({
				sql: `INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
				args: Object.values(value)
			})
		).lastInsertRowid
	);
};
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
				if (id === '\0qa-env') return 'export const env=process.env;';
				if (id === '\0$app/server')
					return 'export const getRequestEvent=()=>globalThis.__rolesQaEvent;';
				if (id === '\0$app/navigation')
					return 'export const goto=()=>{};export const preloadData=()=>{};export const pushState=()=>{};';
			}
		}
	],
	server: { middlewareMode: true, hmr: false, watch: null },
	optimizeDeps: { noDiscovery: true, include: [] },
	appType: 'custom',
	logLevel: 'error'
});

let connection;
const pass = (name) => console.log('PASS', name);
try {
	connection = await vite.ssrLoadModule('/src/lib/server/db/index.ts');
	assert.equal(connection.databaseUrl, process.env.DB_URL);
	const module = await vite.ssrLoadModule(
		'/src/routes/(input-nilai)/asesmen-martikulasi/+page.server.ts'
	);
	const access = await vite.ssrLoadModule('/src/lib/server/martikulasi-access.ts');
	const recap = await vite.ssrLoadModule('/src/routes/(input-nilai)/nilai-akhir/+page.server.ts');
	const leger = await vite.ssrLoadModule('/src/routes/api/leger-metadata/+server.ts');
	const levels = await vite.ssrLoadModule('/src/lib/server/martikulasi-levels.ts');
	const ensure = await vite.ssrLoadModule('/src/lib/server/db/ensure-martikulasi.ts');
	await ensure.ensureMartikulasiSchema();
	const seedClass = await one(
		'SELECT k.* FROM kelas k JOIN semester s ON s.id=k.semester_id JOIN tahun_ajaran t ON t.id=s.tahun_ajaran_id WHERE s.is_aktif=1 AND t.is_aktif=1 LIMIT 1'
	);
	assert.ok(seedClass);
	const school = Number(seedClass.sekolah_id),
		semester = Number(seedClass.semester_id),
		year = Number(seedClass.tahun_ajaran_id),
		tag = randomUUID();
	const employee = await insert('pegawai', {
		sekolah_id: school,
		nama: 'QA Guru ' + tag,
		nip: '',
		jenis: 'guru',
		status: 'aktif'
	});
	const guardian = await insert('pegawai', {
		sekolah_id: school,
		nama: 'QA Asuh ' + tag,
		nip: '',
		jenis: 'wali_asuh',
		status: 'aktif'
	});
	const ownClass = await insert('kelas', {
		...seedClass,
		nama: 'QA A ' + tag,
		wali_kelas_id: employee
	});
	const otherClass = await insert('kelas', {
		...seedClass,
		nama: 'QA B ' + tag,
		wali_kelas_id: null
	});
	const seed = await one('SELECT * FROM murid WHERE sekolah_id=? LIMIT 1', [school]);
	const pupils = [];
	for (let i = 0; i < 23; i++)
		pupils.push(
			await insert('murid', {
				...seed,
				kelas_id: i === 22 ? otherClass : ownClass,
				semester_id: semester,
				nama: `QA ${String(i).padStart(2, '0')} ${tag}`,
				nis: `qa-${i}-${tag}`,
				nisn: '',
				wali_asuh_pegawai_id: i === 0 || i === 22 ? guardian : null,
				dapodik_peserta_didik_id: null,
				dapodik_anggota_rombel_id: null
			})
		);
	const base = {
		id: 999999,
		type: 'user',
		roles: ['user'],
		pegawaiId: employee,
		sekolahId: school,
		permissions: [],
		waliKelasIds: [ownClass]
	};
	const users = {
		homeroom: base,
		guardian: {
			...base,
			type: 'wali_asuh',
			roles: ['wali_asuh'],
			pegawaiId: guardian,
			waliKelasIds: []
		},
		kesiswaan: { ...base, roles: ['waka_kesiswaan'], pegawaiId: null, waliKelasIds: [] },
		teacher: { ...base, waliKelasIds: [], pegawaiId: null },
		dorm: {
			...base,
			type: 'wali_asrama',
			roles: ['wali_asrama'],
			pegawaiId: guardian,
			waliKelasIds: []
		},
		combined: { ...base, roles: ['user', 'wali_asuh'], pegawaiId: employee }
	};
	const academic = await vite.ssrLoadModule('/src/lib/server/academic-assessment-access.ts');
	const assignments = await vite.ssrLoadModule('/src/lib/server/mapel-access.ts');
	const subjects = await vite.ssrLoadModule(
		'/src/routes/(mata-pelajaran)/intrakurikuler/+page.server.ts'
	);
	const tp = await vite.ssrLoadModule('/src/routes/(mata-pelajaran)/intrakurikuler/[id]/tp-rl/+page.server.ts');
	const teacher = {
		...users.teacher,
		id: await insert('auth_user', {
			username: 'qa-mapel-' + tag, username_normalized: 'qa-mapel-' + tag,
			password_hash: 'fixture', password_salt: 'fixture', type: 'user',
			sekolah_id: school, kelas_id: ownClass
		})
	};
	const mixed = { ...base, id: teacher.id };
	const classSubject = (classId, nama) => insert('mata_pelajaran', {
		kelas_id: classId, nama, jenis: 'wajib'
	});
	const geography = await classSubject(ownClass, 'Geografi QA');
	const mathOwn = await classSubject(ownClass, 'Matematika QA');
	const geographyOther = await classSubject(otherClass, 'Geografi QA');
	const mathOther = await classSubject(otherClass, 'Matematika QA');
	for (const classId of [ownClass, otherClass])
		await insert('auth_user_kelas', { auth_user_id: teacher.id, kelas_id: classId });
	for (const subjectId of [geography, mathOther])
		await insert('auth_user_mata_pelajaran', { auth_user_id: teacher.id, mata_pelajaran_id: subjectId });

	const userLocals = (user) => ({ user, sekolah: { id: school } });
	const forbidden = (cause) => cause.status === 403;
	assert.deepEqual([...(await assignments.getAksesMapelUser(teacher, ownClass)).ids], [geography]);
	assert.deepEqual([...(await assignments.getAksesMapelUser(teacher, otherClass)).ids], [mathOther]);
	await academic.assertAcademicSubjectAccess(userLocals(teacher), geography);
	await academic.assertAcademicAssessmentAccess(userLocals(teacher), pupils[0], ownClass, geography);
	await assert.rejects(() => academic.assertAcademicSubjectAccess(userLocals(teacher), mathOwn), forbidden);
	await assert.rejects(() => academic.assertAcademicSubjectAccess(userLocals(teacher), geographyOther), forbidden);
	await assert.rejects(() => academic.assertAcademicAssessmentAccess(userLocals(teacher), pupils[0], ownClass, mathOwn), forbidden);
	await academic.assertAcademicSubjectAccess(userLocals(mixed), mathOwn);
	await academic.assertAcademicSubjectAccess(userLocals(mixed), mathOther);
	await assert.rejects(() => academic.assertAcademicSubjectAccess(userLocals(mixed), geographyOther), forbidden);
	await assert.rejects(() => academic.assertClassGradeOverviewAccess(userLocals(mixed), otherClass), forbidden);
	await assert.rejects(() => academic.assertClassGradeOverviewAccess(userLocals(teacher), ownClass), forbidden);

	const inactive = await one('SELECT * FROM semester WHERE is_aktif=0 LIMIT 1');
	assert.ok(inactive);
	const inactiveClass = await insert('kelas', {
		...seedClass, nama: 'QA semester lama ' + tag, tahun_ajaran_id: inactive.tahun_ajaran_id,
		semester_id: inactive.id, wali_kelas_id: employee
	});
	const geographyOld = await classSubject(inactiveClass, 'Geografi QA');
	await assert.rejects(() => academic.assertAcademicSubjectAccess(userLocals(mixed), geographyOld), forbidden);
	const report = await vite.ssrLoadModule('/src/routes/cetak/rapor/preview-data.ts');
	for (const [account, student] of [[teacher, pupils[0]], [mixed, pupils[22]]]) {
		const url = new URL('http://localhost/cetak/rapor.json?murid_id=' + student);
		await assert.rejects(
			() => report.getRaporPreviewPayload({ locals: userLocals(account), url }),
			forbidden
		);
	}
	const exportSubjects = await vite.ssrLoadModule('/src/routes/(mata-pelajaran)/intrakurikuler/export_mapel/+server.ts');
	await assert.rejects(
		() => exportSubjects.GET({ locals: userLocals(teacher), cookies: { get: () => String(ownClass) } }),
		forbidden
	);
	pass('Pasangan mapel, kelas, semester, dan tugas wali kelas');

	const post = (user, fields, id) => {
		const form = new FormData();
		for (const [key, value] of Object.entries(fields)) form.set(key, String(value));
		return {
			locals: userLocals(user), params: { id: String(id) },
			request: new Request('http://localhost/intrakurikuler', { method: 'POST', body: form })
		};
	};
	const objective = await insert('tujuan_pembelajaran', {
		mata_pelajaran_id: mathOwn, lingkup_materi: 'QA lama', deskripsi: 'QA lama'
	});
	await assert.rejects(() => tp.actions.save(post(teacher, {}, mathOwn)), forbidden);
	const deniedDelete = await tp.actions.delete(post(teacher, { ids: objective }, geography));
	assert.equal(deniedDelete.status, 400);
	assert.ok(await one('SELECT id FROM tujuan_pembelajaran WHERE id=?', [objective]));
	const saved = await tp.actions.save(post(teacher, {
		mode: 'create', lingkupMateri: 'QA wilayah', 'entries.0.deskripsi': 'QA peta'
	}, geography));
	assert.ok(saved.message, JSON.stringify(saved));
	pass('Guru mapel dapat mengisi LM dan TP pada penugasannya');

	const catalog = await vite.ssrLoadModule('/src/lib/server/db/ensure-jadwal-kurikulum.ts');
	await catalog.ensureJadwalKurikulumSchema();
	const newMaster = (code, nama, jenjang) => insert('jadwal_mata_pelajaran', {
		sekolah_id: school, kode: code + tag, nama, jenjang, kategori: 'akademik', aktif: 1
	});
	const master = await newMaster('QA-GEO-', 'Geografi QA', 'semua');
	const unavailable = await newMaster('QA-KELUAR-', 'QA di luar jenjang', 'sma');
	const curriculum = await vite.ssrLoadModule('/src/lib/server/mapel-kurikulum.ts');
	const identitySchema = await vite.ssrLoadModule('/src/lib/server/db/ensure-education-units.ts');
	await identitySchema.ensureEducationUnitsSchema();
	await client.execute({
		sql: 'UPDATE sekolah SET jenjang_pendidikan=?,jenjang_variant=NULL WHERE id=?',
		args: ['smp', school]
	});
	const level = await curriculum.prepareCurriculumCatalog(school, ownClass);
	assert.ok(level.includes('smp'));
	const deniedPull = await subjects.actions.tarik_mapel(post(teacher, { kelasId: ownClass, masterId: master }));
	assert.equal(deniedPull.status, 403);
	const outsidePull = await subjects.actions.tarik_mapel(post(mixed, { kelasId: otherClass, masterId: master }));
	assert.equal(outsidePull.status, 403);
	const wrongLevel = await subjects.actions.tarik_mapel(post(mixed, { kelasId: ownClass, masterId: unavailable }));
	assert.equal(wrongLevel.status, 409);
	const link = await subjects.actions.tarik_mapel(post(mixed, { kelasId: ownClass, masterId: master }));
	assert.ok(link.message);
	assert.equal((await one('SELECT mata_pelajaran_id FROM mapel_kurikulum_link WHERE jadwal_mapel_id=?', [master])).mata_pelajaran_id, geography);
	assert.equal((await subjects.actions.tarik_mapel(post(mixed, { kelasId: ownClass, masterId: master }))).status, 409);
	pass('Tarik mapel sesuai jenjang dan tautkan ID lama tanpa duplikasi');

	const event = (user, kelasId, fields = {}, method = 'POST') => {
		const form = new FormData();
		for (const [key, value] of Object.entries(fields)) form.set(key, String(value));
		const url = new URL('http://localhost/asesmen-martikulasi');
		return {
			locals: { user, sekolah: { id: school } },
			url,
			cookies: { get: () => String(kelasId) },
			depends: () => {},
			parent: async () => ({ kelasAktif: { id: kelasId } }),
			request: new Request(url, { method, body: method === 'POST' ? form : undefined })
		};
	};
	for (const kind of ['formatif', 'sumatif']) {
		const grades = await vite.ssrLoadModule('/src/routes/(input-nilai)/asesmen-' + kind + '/+page.server.ts');
		const gradeEvent = (user, classId, subjectId) => {
			const request = event(user, classId, {}, 'GET');
			request.parent = async () => ({ kelasAktif: { id: classId }, user });
			if (subjectId) request.url.searchParams.set('mapel_id', String(subjectId));
			return request;
		};
		const own = await grades.load(gradeEvent(teacher, ownClass, mathOwn));
		assert.deepEqual(own.mapelList.map((mapel) => mapel.value), [String(geography)]);
		assert.equal(own.selectedMapel.id, geography);
		const other = await grades.load(gradeEvent(teacher, otherClass, geographyOther));
		assert.deepEqual(other.mapelList.map((mapel) => mapel.value), [String(mathOther)]);
		assert.equal(other.selectedMapel.id, mathOther);
		const homeroom = await grades.load(gradeEvent(mixed, ownClass, mathOwn));
		assert.ok(homeroom.mapelList.some((mapel) => mapel.value === String(mathOwn)));
		assert.equal(homeroom.selectedMapel.id, mathOwn);
	}
	pass('Daftar nilai formatif dan sumatif hanya memuat mapel sesuai penugasan');

	const auth = await vite.ssrLoadModule('/src/lib/server/auth.ts');
	const password = 'Qa-' + randomUUID();
	const { hash, salt } = auth.hashPassword(password);
	const religionEmployee = await insert('pegawai', {
		sekolah_id: school, nama: 'QA Guru PABP ' + tag, nip: '', jenis: 'guru', status: 'aktif'
	});
	const religionUsername = 'qa-pabp-' + tag;
	const religionTeacher = {
		...teacher,
		id: await insert('auth_user', {
			username: religionUsername, username_normalized: religionUsername,
			password_hash: hash, password_salt: salt, type: 'user',
			sekolah_id: school, kelas_id: ownClass, pegawai_id: religionEmployee
		})
	};
	assert.equal((await auth.authenticateUser(religionUsername, password))?.id, religionTeacher.id);
	const islamName = 'Pendidikan Agama Islam dan Budi Pekerti';
	const islamOwn = await classSubject(ownClass, islamName);
	const islamOther = await classSubject(otherClass, islamName);
	const catholicOther = await classSubject(otherClass, 'Pendidikan Agama Katolik dan Budi Pekerti');
	const islamOld = await classSubject(inactiveClass, islamName);
	for (const classId of [ownClass, otherClass, inactiveClass])
		await insert('auth_user_kelas', { auth_user_id: religionTeacher.id, kelas_id: classId });
	await insert('auth_user_mata_pelajaran', {
		auth_user_id: religionTeacher.id, mata_pelajaran_id: islamOwn
	});
	assert.deepEqual([...(await assignments.getAksesMapelUser(religionTeacher, otherClass)).ids], [islamOther]);
	await assert.rejects(() => academic.assertAcademicSubjectAccess(userLocals(religionTeacher), catholicOther), forbidden);
	await assert.rejects(() => academic.assertAcademicSubjectAccess(userLocals(religionTeacher), islamOld), forbidden);
	await assert.rejects(() => academic.assertAcademicSubjectAccess(userLocals(religionTeacher), mathOther), forbidden);
	const agamaTp = await tp.actions.save(post(religionTeacher, {
		mode: 'create', lingkupMateri: 'QA Agama', 'entries.0.deskripsi': 'QA Tujuan PABP'
	}, islamOther));
	assert.ok(agamaTp.message);
	const storedTp = await one('SELECT id FROM tujuan_pembelajaran WHERE mata_pelajaran_id=?', [islamOther]);
	const editedTp = await tp.actions.save(post(religionTeacher, {
		mode: 'edit', lingkupMateri: 'QA Agama', 'entries.0.id': storedTp.id, 'entries.0.deskripsi': 'QA TP diperbarui'
	}, islamOther));
	assert.ok(editedTp.message);
	assert.equal((await one('SELECT deskripsi FROM tujuan_pembelajaran WHERE id=?', [storedTp.id])).deskripsi, 'QA TP diperbarui');
	const mathAssignment = await insert('auth_user_mata_pelajaran', {
		auth_user_id: religionTeacher.id, mata_pelajaran_id: mathOther
	});
	assert.deepEqual([...(await assignments.getAksesMapelUser(religionTeacher, otherClass)).ids], [mathOther]);
	await client.execute({ sql: 'DELETE FROM auth_user_mata_pelajaran WHERE id=?', args: [mathAssignment] });
	const parentAgama = await classSubject(otherClass, 'Pendidikan Agama dan Budi Pekerti');
	await insert('auth_user_mata_pelajaran', {
		auth_user_id: religionTeacher.id, mata_pelajaran_id: parentAgama
	});
	assert.deepEqual([...(await assignments.getAksesMapelUser(religionTeacher, otherClass)).ids], []);
	assert.deepEqual([...(await assignments.getAksesMapelUser(religionTeacher, ownClass)).ids], [islamOwn]);
	await assert.rejects(() => academic.assertAcademicSubjectAccess(userLocals(religionTeacher), catholicOther), forbidden);
	pass('Guru PAPB dapat mengubah TP sesuai penugasan, dan PAPB Umum tidak membuka varian agama');

	const catholicName = 'Pendidikan Agama Katolik dan Budi Pekerti';
	const catholicOwn = await classSubject(ownClass, catholicName);
	await insert('auth_user_mata_pelajaran', {
		auth_user_id: religionTeacher.id, mata_pelajaran_id: catholicOwn
	});
	const [catholic, christian, muslim, unknown] = pupils;
	for (const [id, agama] of [[catholic, 'Katholik'], [christian, 'Protestan'], [muslim, 'Islam'], [unknown, '']]) {
		await client.execute({ sql: 'UPDATE murid SET agama=? WHERE id=?', args: [agama, id] });
	}
	const catholicTP = await insert('tujuan_pembelajaran', {
		mata_pelajaran_id: catholicOwn, lingkup_materi: 'QA Agama', deskripsi: 'QA PAPB Katolik', bobot: 100
	});
	for (const kind of ['formatif', 'sumatif']) {
		const list = await vite.ssrLoadModule('/src/routes/(input-nilai)/asesmen-' + kind + '/+page.server.ts');
		const listEvent = event(religionTeacher, ownClass, {}, 'GET');
		listEvent.parent = async () => ({ kelasAktif: { id: ownClass }, user: religionTeacher });
		listEvent.url.searchParams.set('mapel_id', String(catholicOwn));
		const data = await list.load(listEvent);
		assert.deepEqual(new Set(data.mapelList.map((mapel) => mapel.value)), new Set([String(islamOwn), String(catholicOwn)]));
		assert.ok(data.daftarMurid.some((row) => row.id === catholic && row.canNilai));
		assert.ok(!data.daftarMurid.some((row) => [christian, muslim, unknown].includes(row.id)));

		const form = await vite.ssrLoadModule('/src/routes/(input-nilai)/asesmen-' + kind + '/formulir-asesmen/+page.server.ts');
		const formEvent = (id, user = religionTeacher) => ({
			locals: userLocals(user),
			url: new URL('http://localhost/formulir-asesmen?murid_id=' + id + '&mapel_id=' + catholicOwn),
			depends: () => {}
		});
		assert.equal((await form.load(formEvent(catholic))).mapel.id, catholicOwn);
		await assert.rejects(() => form.load(formEvent(christian)), forbidden);
		await assert.rejects(() => form.load(formEvent(unknown, mixed)), forbidden);
		assert.equal((await form.load(formEvent(catholic, mixed))).mapel.id, catholicOwn);
		const fields = {
			muridId: catholic, mapelId: catholicOwn, 'entries.0.tujuanPembelajaranId': catholicTP,
			'entries.0.status': 'ya', 'entries.0.nilai': '84'
		};
		assert.ok((await form.actions.save(post(religionTeacher, fields))).message);
		await assert.rejects(() => form.actions.save(post(religionTeacher, { ...fields, muridId: christian })), forbidden);
	}

	const papbImport = await vite.ssrLoadModule('/src/routes/api/asesmen-sumatif/import/+server.ts');
	const PapbExcel = (await import('exceljs')).default;
	const papbWorkbook = new PapbExcel.Workbook();
	const sheet = papbWorkbook.addWorksheet('Nilai');
	sheet.getRow(3).values = ['Nama', 'QA Agama', 'Sumatif Tengah Semester', 'Sumatif Akhir Semester'];
	for (const [index, id] of [catholic, christian].entries()) {
		const { nama } = await one('SELECT nama FROM murid WHERE id=?', [id]);
		sheet.getRow(5 + index).values = [nama, 86, 80, 90];
	}
	const excelForm = new FormData();
	excelForm.set('kelas_id', String(ownClass));
	excelForm.set('mapel_id', String(catholicOwn));
	excelForm.set('file', new File([await papbWorkbook.xlsx.writeBuffer()], 'nilai-papb.xlsx'));
	const response = await papbImport.POST({
		locals: userLocals(religionTeacher),
		request: new Request('http://localhost/api/asesmen-sumatif/import', { method: 'POST', body: excelForm })
	});
	assert.equal(response.status, 200);
	const { details } = await response.json();
	assert.equal(details.imported, 1);
	assert.equal(details.skipped, 1);
	assert.match(details.errors[0], /Varian PAPB tidak sesuai/);
	assert.equal(await one('SELECT id FROM asesmen_sumatif WHERE murid_id=? AND mata_pelajaran_id=?', [christian, catholicOwn]), undefined);
	pass('Daftar, buka/simpan Formatif dan Sumatif, serta impor PAPB mengikuti agama murid');

	const { canAccessMenu } = await vite.ssrLoadModule('/src/lib/role-menu-access.ts');
	const unassignedClass = await insert('kelas', {
		...seedClass, nama: 'QA tanpa penugasan ' + tag, wali_kelas_id: null
	});
	for (const [slug, group, activity] of [
		['kokurikuler', '(mata-pelajaran)', 'kokurikuler'],
		['asesmen-kokurikuler', '(input-nilai)', 'kokurikuler'],
		['ekstrakurikuler', '(mata-pelajaran)', 'ekstrakurikuler'],
		['nilai-ekstrakurikuler', '(input-nilai)', 'ekstrakurikuler']
	]) {
		const allowed = activity === 'kokurikuler' ? teacher : users.kesiswaan;
		const denied = activity === 'kokurikuler' ? users.kesiswaan : teacher;
		assert.equal(canAccessMenu(mixed, '/' + slug), true);
		assert.equal(canAccessMenu(allowed, '/' + slug), true);
		assert.equal(canAccessMenu(denied, '/' + slug), false);
		const page = await vite.ssrLoadModule('/src/routes/' + group + '/' + slug + '/+page.server.ts');
		await page.load(event(mixed, ownClass, {}, 'GET'));
		await page.load(event(allowed, otherClass, {}, 'GET'));
		await assert.rejects(() => page.load(event(denied, otherClass, {}, 'GET')), forbidden);
		await assert.rejects(() => page.load(event(allowed, inactiveClass, {}, 'GET')), forbidden);
		if (activity === 'kokurikuler')
			await assert.rejects(() => page.load(event(allowed, unassignedClass, {}, 'GET')), forbidden);
	}
	assert.equal(canAccessMenu(mixed, '/asesmen-keasramaan'), false);
	assert.equal(canAccessMenu(users.kesiswaan, '/asesmen-sumatif'), false);
	await assert.rejects(
		() => academic.assertClassGradeOverviewAccess(userLocals(users.kesiswaan), ownClass),
		forbidden
	);
	await academic.assertAcademicAssessmentAccess(userLocals(teacher), pupils[0], ownClass, 'kokurikuler');
	await academic.assertAcademicAssessmentAccess(userLocals(users.kesiswaan), pupils[0], ownClass, 'ekstrakurikuler');
	await assert.rejects(
		() => academic.assertAcademicAssessmentAccess(userLocals(teacher), pupils[0], ownClass, 'ekstrakurikuler'),
		forbidden
	);
	const koko = await vite.ssrLoadModule('/src/routes/(input-nilai)/asesmen-kokurikuler/+page.server.ts');
	const { nilaiKategoriOptions } = await vite.ssrLoadModule('/src/lib/kokurikuler.ts');
	const { profilPelajarPancasilaDimensions } = await vite.ssrLoadModule('/src/lib/statics.ts');
	const dimensi = profilPelajarPancasilaDimensions[0].key;
	const kokoId = await insert('kokurikuler', {
		kelas_id: otherClass, kode: 'QA-KOKO-' + tag, tujuan: 'QA Kokurikuler', dimensi: JSON.stringify([dimensi])
	});
	const kokoResult = await koko.actions.nilai(event(teacher, otherClass, {
		muridId: pupils[22], kokurikulerId: kokoId, ['nilai.' + dimensi]: nilaiKategoriOptions[0].value
	}));
	assert.equal(kokoResult.updated.length, 1);
	const extra = await vite.ssrLoadModule('/src/routes/(input-nilai)/nilai-ekstrakurikuler/form-asesmen/+page.server.ts');
	const extraId = await insert('ekstrakurikuler', { kelas_id: otherClass, nama: 'QA Ekstrakurikuler' });
	const goalId = await insert('ekstrakurikuler_tujuan', { ekstrakurikuler_id: extraId, deskripsi: 'QA Tujuan' });
	const extraFields = { muridId: pupils[22], ekstrakurikulerId: extraId, ['nilai.' + goalId]: 'baik' };
	const extraResult = await extra.actions.save(event(users.kesiswaan, otherClass, extraFields));
	assert.equal(extraResult.nilai[0].kategori, 'baik');
	await assert.rejects(() => extra.actions.save(event(teacher, otherClass, extraFields)), forbidden);
	pass('Guru Mapel mengakses Kokurikuler sesuai kelas dan Waka Kesiswaan mengakses Ekstrakurikuler di sekolahnya');

	const save = (user, kelasId, muridId) =>
		module.actions.simpan(
			event(user, kelasId, {
				tahunAjaranId: year,
				kelasId,
				muridId,
				levelPenempatan: 'madya',
				nilai_literasi_capaianAwal: '40',
				nilai_literasi_capaianAkhir: '70',
				nilai_numerasi_capaianAkhir: '75',
				nilai_sains_capaianAkhir: '64',
				nilai_bahasa_inggris_capaianAkhir: '49',
				nilai_keagamaan_akhlak_deskripsiCapaian: 'B',
				nilai_kepemimpinan_kesamaptaan_deskripsiCapaian: 'C',
				nilai_sosial_kepribadian_deskripsiCapaian: 'B',
				nilai_kemandirian_keasramaan_capaianAkhir: '99',
				nilai_kemandirian_keasramaan_deskripsiCapaian: 'B'
			})
		);
	for (const [name, cls, count] of [
		['homeroom', ownClass, 20],
		['guardian', ownClass, 1],
		['kesiswaan', ownClass, 20],
		['guardian', otherClass, 1]
	]) {
		const data = await module.load(event(users[name], cls, {}, 'GET'));
		assert.equal(data.daftarMurid.length, count);
		assert.equal(data.canEdit, true);
	}
	assert.equal((await module.load(event(users.homeroom, otherClass, {}, 'GET'))).jumlahMurid, 0);
	assert.equal((await module.load(event(users.guardian, ownClass, {}, 'GET'))).jumlahMurid, 1);
	assert.deepEqual(await access.martikulasiClassIds(users.homeroom, school, semester), [ownClass]);
	assert.ok(
		(await access.martikulasiClassIds(users.guardian, school, semester)).includes(otherClass)
	);
	assert.ok(
		(await access.martikulasiClassIds(users.kesiswaan, school, semester)).includes(otherClass)
	);
	pass(
		'Daftar dan pemilih kelas: wali kelas hanya kelas binaan; wali asuh hanya anak binaan; Waka Kesiswaan lintas kelas'
	);
	assert.ok((await save(users.homeroom, ownClass, pupils[0])).message);
	assert.ok((await save(users.guardian, otherClass, pupils[22])).message);
	assert.ok((await save(users.kesiswaan, ownClass, pupils[1])).message);
	for (const [user, cls, pupil] of [
		[users.homeroom, otherClass, pupils[22]],
		[users.guardian, ownClass, pupils[1]],
		[users.teacher, ownClass, pupils[0]],
		[users.dorm, ownClass, pupils[0]]
	])
		assert.ok([400, 403].includes((await save(user, cls, pupil)).status));
	pass('Simpan per murid menerima penugasan yang sah dan menolak ID murid/kelas di luar penugasan');
	const mass = (scope, ids) =>
		module.actions.isi_massal(
			event(users.guardian, ownClass, {
				tahunAjaranId: year,
				kelasId: ownClass,
				scope,
				muridIds: JSON.stringify(ids),
				field: 'levelPenempatan',
				value: 'mahir'
			})
		);
	assert.equal((await mass('terpilih', [pupils[0], pupils[1]])).status, 403);
	assert.equal((await mass('semua', [])).updated, 1);
	assert.equal(
		(
			await one(
				'SELECT level_penempatan level FROM martikulasi_hasil WHERE murid_id=? AND tahun_ajaran_id=?',
				[pupils[1], year]
			)
		).level,
		'madya'
	);
	pass(
		'Pengisian massal Semua tetap hanya anak binaan; pilihan campuran ditolak tanpa perubahan parsial'
	);
	const oldYear = await insert('tahun_ajaran', {
		...(await one('SELECT * FROM tahun_ajaran WHERE id=?', [year])),
		nama: 'QA older ' + tag,
		is_aktif: 0
	});
	await insert('martikulasi_hasil', {
		sekolah_id: school,
		tahun_ajaran_id: oldYear,
		kelas_id: ownClass,
		murid_id: pupils[2],
		level_penempatan: 'dasar',
		status_kelengkapan: 'belum_lengkap',
		updated_at: new Date().toISOString()
	});
	const current = await levels.getMartikulasiLevels(school, ownClass, pupils.slice(0, 3));
	assert.equal(current.get(pupils[0]), 'Level Mahir');
	assert.equal(current.get(pupils[1]), 'Level Madya');
	assert.equal(current.get(pupils[2]), null);

	const seedSemester = await one('SELECT * FROM semester WHERE id=?', [semester]);
	const otherSemester = await one('SELECT id FROM semester WHERE tahun_ajaran_id=? AND id<>?', [
		year,
		semester
	]);
	const secondSemester = Number(
		otherSemester?.id ??
			(await insert('semester', {
				...seedSemester,
				tipe: seedSemester.tipe === 'ganjil' ? 'genap' : 'ganjil',
				is_aktif: 0
			}))
	);
	const secondClass = await insert('kelas', {
		...seedClass,
		nama: 'QA linked ' + tag,
		semester_id: secondSemester,
		wali_kelas_id: null
	});
	const linkedStudent = await insert('murid', {
		...(await one('SELECT * FROM murid WHERE id=?', [pupils[0]])),
		semester_id: secondSemester,
		kelas_id: secondClass
	});
	const identity = 'qa-' + randomUUID();
	for (const [murid, sem] of [
		[pupils[0], semester],
		[linkedStudent, secondSemester]
	])
		await client.execute({
			sql: 'INSERT INTO murid_identity_link (sekolah_id,murid_id,semester_id,identity_uid) VALUES(?,?,?,?)',
			args: [school, murid, sem, identity]
		});
	assert.equal(
		(await levels.getMartikulasiLevels(school, secondClass, [linkedStudent])).get(linkedStudent),
		'Level Mahir'
	);
	pass('Level Martikulasi mengikuti identitas murid antarsemester dalam tahun ajaran yang sama');
	// Legacy levels retain their human-readable labels.
	await client.execute({
		sql: "UPDATE martikulasi_hasil SET level_penempatan='siap_dengan_pendampingan' WHERE murid_id=? AND tahun_ajaran_id=?",
		args: [pupils[1], year]
	});
	const recapData = await recap.load(event(users.homeroom, ownClass, {}, 'GET'));
	assert.equal(recapData.daftarNilai[0].levelMartikulasi, 'Level Mahir');
	assert.equal(recapData.daftarNilai[1].levelMartikulasi, 'Level Madya');
	assert.equal(recapData.summary.totalMurid, 22);
	const metadataEvent = event(users.homeroom, ownClass, {}, 'GET');
	metadataEvent.url = new URL(`http://localhost/api/leger-metadata?kelas_id=${ownClass}`);
	const meta = await (await leger.GET(metadataEvent)).json();
	assert.equal(meta.murid.length, 22);
	assert.equal(meta.murid[0].levelMartikulasi, 'Level Mahir');

	assert.deepEqual(meta.murid[0].capaianMartikulasi, {
		literasi: '70',
		numerasi: '75',
		sains: '64',
		bahasa_inggris: '49',
		keagamaan_akhlak: 'B',
		kepemimpinan_kesamaptaan: 'C',
		sosial_kepribadian: 'B',
		kemandirian_keasramaan: 'B'
	});
	assert.deepEqual(meta.murid[2].capaianMartikulasi, {});
	assert.equal(meta.martikulasiAspek.akademik.length, 4);
	assert.equal(meta.martikulasiAspek.asrama.length, 4);

	const denied = {
		...metadataEvent,
		url: new URL(`http://localhost/api/leger-metadata?kelas_id=${otherClass}`)
	};
	await assert.rejects(
		() => leger.GET(denied),
		(error) => error.status === 403
	);
	pass(
		'Rekap dan metadata leger mengambil seluruh murid, label lama dinormalisasi, tahun sebelumnya tidak bocor, ekspor kelas lain ditolak'
	);
	// Run the actual component export function and reopen its generated XLSX.
	const { readFile, writeFile } = await import('node:fs/promises');
	const ts = await import('typescript');
	const { default: ExcelJS } = await import('exceljs');
	let source = (await readFile('src/lib/components/LegerDownload.svelte', 'utf8'))
		.match(/<script lang="ts">([\s\S]*?)<\/script>/)[1]
		.replace(/import Icon[^;]+;/, '');
	const js = ts.transpileModule(source, {
		compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
	}).outputText;
	const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
	for (const subjectCount of [1, 2, 12, 20]) {
		const headers = Array.from({ length: subjectCount }, (_, i) => ({
			id: i + 1,
			nama: 'Mapel ' + (i + 1)
		}));
		const fixture = {
			...meta,
			headers,
			kokRows: subjectCount === 1 ? [] : [{ id: 1, nama: 'Kok 1' }],
			ekstrakRows:
				subjectCount === 1
					? []
					: [
							{ id: 1, nama: 'Eks 1' },
							{ id: 2, nama: 'Eks 2' }
						],
			murid: meta.murid.map((m, index) => ({
				...m,
				nilai: {
					...Object.fromEntries(
						headers.map((h) => [String(h.id), index === 2 ? null : index === 3 ? 0 : 80])
					),
					kok_1: 'Baik',
					eks_1: 'Cukup',
					eks_2: 'Sangat Baik'
				}
			}))
		};
		let blob;
		const doc = { body: { appendChild() {} }, createElement: () => ({ click() {}, remove() {} }) };
		await new AsyncFunction(
			'$props',
			'fetch',
			'document',
			'URL',
			'alert',
			js + '\nawait downloadLeger();'
		)(
			() => ({ kelasId: ownClass }),
			async () => ({ ok: true, json: async () => fixture }),
			doc,
			{
				createObjectURL: (b) => {
					blob = b;
					return 'blob:qa';
				},
				revokeObjectURL() {}
			},
			(message) => {
				throw new Error(message);
			}
		);
		assert.ok(blob);
		if (subjectCount === 2)
			await writeFile(
				path.join(folder, 'leger-aspek-preview.xlsx'),
				Buffer.from(await blob.arrayBuffer())
			);
		const wb = new ExcelJS.Workbook();
		await wb.xlsx.load(await blob.arrayBuffer());
		const ws = wb.getWorksheet('Leger');
		const avg = 2 + subjectCount + fixture.kokRows.length + fixture.ekstrakRows.length + 2;
		const level = avg + 1;
		assert.equal(ws.getCell(3, avg).value, 'Rata-rata Intrakurikuler');
		assert.equal(ws.getCell(3, level).value, 'Level Martikulasi');
		assert.equal(ws.getCell(6, level).value, 'Level Mahir');
		assert.equal(ws.getCell(7, level).value, 'Level Madya');
		assert.equal(ws.getCell(8, level).value, '');
		assert.equal(ws.getCell(8, 3).value, '');
		assert.equal(ws.getCell(9, 3).value, 0);
		if (subjectCount >= 3) assert.equal(ws.getCell(6, 5).value, 80);
		else if (fixture.kokRows.length) assert.equal(ws.getCell(6, 3 + subjectCount).value, 'Baik');
		assert.equal(
			ws.getCell(6, avg).formula,
			`IF(COUNT(C6:${ws.getColumn(2 + subjectCount).letter}6)=0,"",ROUND(AVERAGE(C6:${ws.getColumn(2 + subjectCount).letter}6),2))`
		);

		assert.equal(ws.getCell(3, level + 1).value, 'Martikulasi');
		assert.equal(ws.getCell(3, level + 8).master.address, ws.getCell(3, level + 1).address);
		assert.equal(ws.getCell(4, level + 1).value, 'Akademik');
		assert.equal(ws.getCell(4, level + 4).master.address, ws.getCell(4, level + 1).address);
		assert.equal(ws.getCell(4, level + 5).value, 'Asrama');
		assert.equal(ws.getCell(4, level + 8).master.address, ws.getCell(4, level + 5).address);
		const aspects = [...meta.martikulasiAspek.akademik, ...meta.martikulasiAspek.asrama];
		assert.deepEqual(
			aspects.map((_, i) => ws.getCell(5, level + 1 + i).value),
			['LIT', 'NUM', 'IPA', 'BING', 'PAPB', 'KEPM', 'KETR', 'KEMN']
		);
		assert.deepEqual(
			aspects.map((_, i) => ws.getCell(6, level + 1 + i).value),
			[70, 75, 64, 49, 'B', 'C', 'B', 'B']
		);
		for (let i = 0; i < 8; i++) {
			assert.equal(ws.getCell(8, level + 1 + i).value, '');
			assert.equal(ws.getCell(5, level + 1 + i).alignment.textRotation, 90);
			assert.equal(ws.getCell(6, level + 1 + i).alignment.horizontal, 'center');
		}
		assert.equal(ws.getCell(3, level + 9).value, 'Ket');
		assert.equal(ws.getCell(3, 3).value, 'Intrakurikuler');
		assert.equal(ws.getCell(4, 3).master.address, ws.getCell(3, 3).address);
		assert.equal(ws.getCell(5, 3).value, 'Mapel 1');
		assert.equal(ws.getCell(5, 1).master.address, 'A3');
		assert.equal(ws.getCell(5, 2).master.address, 'B3');
		assert.equal(ws.getCell(28, 1).value, 'RATA-RATA');
		assert.equal(
			ws.getCell(28, avg).formula,
			`IF(COUNT(${ws.getColumn(avg).letter}6:${ws.getColumn(avg).letter}27)=0,"",ROUND(AVERAGE(${ws.getColumn(avg).letter}6:${ws.getColumn(avg).letter}27),2))`
		);
	}
	pass(
		'XLSX nyata dibuka ulang: posisi level tepat setelah rata-rata, 2/12/20 mapel, kokurikuler, ekstrakurikuler, rumus dan merge tidak bergeser'
	);
	assert.equal((await query('PRAGMA foreign_key_check')).length, 0);
	console.log('Copy only:', folder);
} finally {
	if (connection) await connection.closeDbClient();
	await vite.close();
	client.close();
}
