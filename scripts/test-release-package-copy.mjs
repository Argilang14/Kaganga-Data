import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

const root = process.cwd();
const stage = path.resolve(process.env.RELEASE_STAGE || 'dist/windows/stage/Kaganga');
const version =
	process.env.RELEASE_RUNTIME_VERSION ||
	JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version;
assert.equal(JSON.parse(await readFile(path.join(stage, 'package.json'), 'utf8')).version, version);
await mkdir(path.join(root, 'tmp'), { recursive: true });
const directory = await mkdtemp(path.join(root, 'tmp', 'release-package-'));
const upgradeSource = process.env.RELEASE_UPGRADE_SOURCE || 'file:./data/database.sqlite3';

async function available(port) {
	return new Promise((resolve) => {
		const socket = net.connect(port, '127.0.0.1');
		socket.once('connect', () => {
			socket.destroy();
			resolve(false);
		});
		socket.once('error', () => {
			socket.destroy();
			resolve(true);
		});
	});
}

async function counts(client) {
	const result = {};
	for (const table of ['sekolah', 'kelas', 'murid', 'pegawai', 'ujian_session', 'ujian_peserta']) {
		const exists = await client.execute({
			sql: "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
			args: [table]
		});
		result[table] = 0;
		if (exists.rows.length)
			result[table] = Number(
				(await client.execute(`SELECT COUNT(*) AS total FROM ${table}`)).rows[0].total
			);
	}
	return result;
}

for (const [index, scenario] of ['fresh', 'upgrade'].entries()) {
	const port = 5160 + index;
	assert.ok(await available(port), `Port QA ${port} sedang digunakan`);
	const base = `http://127.0.0.1:${port}`;
	const state = path.join(directory, scenario);
	await mkdir(state, { recursive: true });
	const databasePath = path.join(state, 'database.sqlite3');
	if (scenario === 'fresh') {
		await copyFile(path.join(stage, 'data', 'database.sqlite3'), databasePath);
	} else {
		const source = createClient({ url: upgradeSource });
		try {
			await source.execute({ sql: 'VACUUM INTO ?', args: [databasePath] });
		} finally {
			source.close();
		}
	}
	const client = createClient({ url: `file:${databasePath}` });
	await client.execute('PRAGMA journal_mode=WAL');
	await client.execute('PRAGMA busy_timeout=10000');
	const before = await counts(client);
	if (scenario === 'fresh') assert.equal(before.murid, 0, 'Paket tidak boleh berisi data murid');
	const env = {
		...process.env,
		PORT: String(port),
		HOST: '127.0.0.1',
		ORIGIN: base,
		DB_URL: `file:${databasePath}`,
		DATABASE_URL: `file:${databasePath}`,
		KAGANGA_DATA_DIR: state,
		KAGANGA_UPDATE_DIR: path.join(state, 'updates'),
		LOCALAPPDATA: state,
		photo: `file:${path.join(state, 'uploads')}`,
		sounds: `file:${path.join(state, 'sounds')}`,
		KAGANGA_SKIP_DRIZZLE: '1',
		NODE_ENV: 'production'
	};
	let server;
	let log = '';
	try {
		const migration = spawnSync(process.execPath, ['scripts/migrate-installed-db.mjs'], {
			cwd: stage,
			env,
			windowsHide: true,
			encoding: 'utf8',
			timeout: 120000
		});
		assert.equal(
			migration.status,
			0,
			`Migrasi ${scenario}: ${migration.error || migration.stderr || migration.stdout}`
		);
		server = spawn(process.execPath, ['start-build.mjs'], {
			cwd: stage,
			env,
			windowsHide: true,
			stdio: ['ignore', 'pipe', 'pipe']
		});
		server.stdout.on('data', (chunk) => {
			log += chunk;
		});
		server.stderr.on('data', (chunk) => {
			log += chunk;
		});
		let ready = false;
		for (let attempt = 0; attempt < 100; attempt++) {
			try {
				ready = (await fetch(`${base}/login`)).status === 200;
			} catch {
				// The copied runtime may still be starting up.
			}
			if (ready) break;
			await new Promise((resolve) => setTimeout(resolve, 300));
		}
		assert.ok(ready, `Paket ${scenario} tidak siap: ${log.slice(-2000)}`);
		const columns = (await client.execute('PRAGMA table_info(auth_user)')).rows;
		assert.ok(columns.some((row) => row.name === 'jabatan_akses'));
		assert.deepEqual(
			await counts(client),
			before,
			'Migrasi harus mempertahankan jumlah data sekolah'
		);
		assert.equal((await client.execute('PRAGMA integrity_check')).rows[0].integrity_check, 'ok');
		assert.equal((await client.execute('PRAGMA foreign_key_check')).rows.length, 0);
		const admin = (
			await client.execute(
				"SELECT id,must_change_password FROM auth_user WHERE type='admin' ORDER BY id LIMIT 1"
			)
		).rows[0];
		assert.ok(admin);
		const school = (await client.execute('SELECT id FROM sekolah ORDER BY id LIMIT 1')).rows[0];
		const token = randomBytes(32).toString('base64url');
		const now = new Date().toISOString();
		await client.execute({
			sql: 'INSERT INTO auth_session(user_id,token_hash,expires_at,created_at,updated_at) VALUES(?,?,?,?,?)',
			args: [
				admin.id,
				createHash('sha256').update(token).digest('hex'),
				new Date(Date.now() + 600000).toISOString(),
				now,
				now
			]
		});
		const headers = {
			cookie: `rapkumer-session=${token}${school ? `; active-sekolah-id=${school.id}` : ''}`
		};
		if (scenario === 'fresh') {
			assert.equal(Number(admin.must_change_password), 1);
			assert.equal(
				(await fetch(base, { headers, redirect: 'manual' })).headers.get('location'),
				'/pengaturan?ganti_password=1'
			);
			const settings = await fetch(`${base}/pengaturan?ganti_password=1`, {
				headers,
				redirect: 'manual'
			});
			assert.equal(settings.status, 200);
			assert.match(await settings.text(), /Ganti Kata Sandi Pertama/);
			const form = new FormData();
			form.set('currentPassword', 'Admin123');
			form.set('newPassword', 'ReleaseCopy123');
			form.set('confirmPassword', 'ReleaseCopy123');
			const changed = await fetch(`${base}/pengaturan?/change-password`, {
				method: 'POST',
				redirect: 'manual',
				headers: { ...headers, origin: base },
				body: form
			});
			assert.equal((await changed.json()).type, 'success');
			const cookie = changed.headers
				.getSetCookie()
				.find((value) => value.startsWith('rapkumer-session='));
			assert.ok(cookie);
			const renewed = { cookie: cookie.split(';')[0] };
			assert.equal(
				(await fetch(base, { headers: renewed, redirect: 'manual' })).headers.get('location'),
				'/sekolah/form?init'
			);
			assert.equal(
				(await fetch(`${base}/sekolah/form?init`, { headers: renewed, redirect: 'manual' })).status,
				200
			);
		} else {
			await client.execute({
				sql: 'UPDATE auth_user SET must_change_password=0 WHERE id=?',
				args: [admin.id]
			});
			for (const route of [
				'/',
				'/pegawai',
				...([
					'2.3.1',
					'2.3.2',
					'2.3.3',
					'2.3.4',
					'2.3.5',
					'2.3.6',
					'2.3.7',
					'2.3.8',
					'2.3.9'
				].includes(version)
					? [
							'/asrama/gedung',
							'/asrama/kamar',
							'/asrama/penghuni',
							'/asrama/penugasan',
							'/asrama/riwayat',
							'/asrama/penempatan',
							'/murid/arsip/rapor',
							'/murid/arsip/rapor?jenis=martikulasi&periode=ras'
						]
					: []),
				...(['2.3.2', '2.3.3', '2.3.4', '2.3.5', '2.3.6', '2.3.7', '2.3.8', '2.3.9'].includes(
					version
				)
					? [
							'/murid/semua',
							'/murid/pasif',
							'/murid/asrama',
							'/akademik',
							'/asrama',
							'/keasramaan',
							'/asesmen-keasramaan',
							'/catatan-wali-asrama',
							'/rekap-nilai-asrama',
							'/cetak-raport'
						]
					: []),
				'/pengguna',
				'/pengaturan',
				'/ujian',
				'/cetak?dokumen=kartu-ujian',
				'/cetak?dokumen=kartu-ujian-meja',
				...(['2.3.4', '2.3.5', '2.3.6', '2.3.7', '2.3.8', '2.3.9'].includes(version)
					? ['/cetak?dokumen=daftar-wali-asuh', '/api/pdf/daftar-wali-asuh']
					: []),
				'/asesmen-martikulasi',
				...(['2.3.6', '2.3.7', '2.3.8', '2.3.9'].includes(version)
					? ['/intrakurikuler', '/asesmen-formatif', '/asesmen-sumatif', '/nilai-akhir']
					: []),
				...(['2.3.7', '2.3.8', '2.3.9'].includes(version)
					? [
							'/absen',
							'/kokurikuler',
							'/asesmen-kokurikuler',
							'/ekstrakurikuler',
							'/nilai-ekstrakurikuler'
						]
					: []),
				...(version === '2.3.9' ? ['/kelengkapan-rapor'] : []),
				'/jurnal-mengajar',
				'/berkas',
				'/persetujuan',
				'/inventaris',
				'/notifikasi',
				'/administrasi/absensi/kegiatan',
				'/administrasi/absensi/monitoring',
				'/administrasi/absensi/monitoring-kelas',
				'/administrasi/absensi/konfirmasi-pulang',
				'/administrasi/absensi/kegiatan/rekap'
			]) {
				if (version === '2.2.3' && route === '/administrasi/absensi/monitoring') continue;
				const response = await fetch(base + route, { headers, redirect: 'manual' });
				assert.equal(response.status, 200, `Paket upgrade ${route}`);
			}
			if (['2.3.6', '2.3.7', '2.3.8', '2.3.9'].includes(version)) {
				const activeClass = (
					await client.execute(
						`SELECT k.id,k.sekolah_id FROM kelas k
					 JOIN semester s ON s.id=k.semester_id JOIN tahun_ajaran t ON t.id=s.tahun_ajaran_id
					 WHERE s.is_aktif=1 AND t.is_aktif=1 ORDER BY k.id LIMIT 1`
					)
				).rows[0];
				assert.ok(activeClass, 'Salinan upgrade memerlukan kelas pada semester aktif.');
				const classHeaders = {
					cookie: `rapkumer-session=${token}; active-sekolah-id=${activeClass.sekolah_id}; active-kelas-id=${activeClass.id}`
				};
				const intrakurikuler = await fetch(`${base}/intrakurikuler?kelas_id=${activeClass.id}`, {
					headers: classHeaders,
					redirect: 'manual'
				});
				assert.equal(intrakurikuler.status, 200, 'Intrakurikuler pada kelas aktif setelah upgrade');
				const links = (await client.execute('PRAGMA foreign_key_list(mapel_kurikulum_link)')).rows;
				assert.deepEqual(
					new Set(links.map((row) => row.table)),
					new Set(['jadwal_mata_pelajaran', 'mata_pelajaran'])
				);
			}
			if (['2.3.3', '2.3.4', '2.3.5', '2.3.6', '2.3.7', '2.3.8', '2.3.9'].includes(version)) {
				for (const [table, column] of [
					['qr_murid', 'token_value'],
					['asrama', 'deleted_at'],
					['asrama_kamar', 'deleted_at']
				]) {
					const columns = (await client.execute(`PRAGMA table_info(${table})`)).rows;
					assert.ok(
						columns.some((row) => row.name === column),
						`Migrasi ${table}.${column}`
					);
				}
				const template = await fetch(`${base}/api/rapor/import-siswa-kelas-template?format=csv`, {
					headers
				});
				assert.equal(template.status, 200, 'Template CSV murid');
				const header = (await template.text()).replace(/^\uFEFF/, '').split(/\r?\n/)[0];
				assert.equal(header.split(';').length, 67, 'Template harus memuat 67 kolom');
				assert.match(header, /Kode QR Murid/);
			}
			if (['2.3.4', '2.3.5', '2.3.6', '2.3.7', '2.3.8', '2.3.9'].includes(version)) {
				const columns = (await client.execute('PRAGMA table_info(asrama)')).rows;
				assert.ok(
					columns.some((column) => column.name === 'semester_id'),
					'Asrama memiliki periode'
				);
				assert.equal(
					(
						await client.execute(
							`SELECT COUNT(*) AS total FROM asrama a JOIN semester s ON s.id=a.semester_id JOIN tahun_ajaran t ON t.id=s.tahun_ajaran_id WHERE a.sekolah_id<>t.sekolah_id`
						)
					).rows[0].total,
					0,
					'Periode asrama tetap dalam sekolah yang sama'
				);
				const roster = await fetch(`${base}/api/pdf/daftar-wali-asuh`, { headers });
				assert.equal(roster.status, 200);
				const context = await roster.json();
				assert.equal(typeof context.period, 'string');
				for (const group of ['classes', 'dorms', 'caregivers'])
					assert.ok(Array.isArray(context[group]));
			}
			if (['2.3.8', '2.3.9'].includes(version)) {
				const columns = (await client.execute('PRAGMA table_info(murid_lifecycle)')).rows;
				const waitingDorm = columns.find((column) => column.name === 'waiting_dorm_placement');
				assert.equal(waitingDorm?.dflt_value, '0', 'Migrasi penempatan asrama');
			}
			const update = await fetch(`${base}/api/updates/latest`, { headers });
			assert.equal(update.status, 200, 'Pemeriksaan pembaruan paket');
			assert.equal(update.headers.get('cache-control'), 'no-store');
			const payload = await update.json();
			assert.equal(payload.currentVersion, version);
			if (process.env.RELEASE_EXPECTED_LATEST) {
				assert.equal(payload.latest.version, process.env.RELEASE_EXPECTED_LATEST);
				assert.equal(
					payload.updateAvailable,
					process.env.RELEASE_EXPECT_UPDATE === '1',
					'Status pembaruan sesuai versi runtime yang diuji'
				);
			}
			if (process.env.RELEASE_INSTALLER_SHA256) {
				const asset = payload.latest.assets.find(
					(item) => item.name === `KagangaSetup-v${payload.latest.version}.exe`
				);
				assert.ok(asset, 'Installer Kaganga tersedia pada Latest');
				const response = await fetch(`${base}/api/updates/download`, {
					method: 'POST',
					headers: { ...headers, origin: base, 'content-type': 'application/json' },
					body: JSON.stringify({ version: payload.latest.version, assetId: asset.id })
				});
				assert.equal(response.status, 202, await response.clone().text());
				const started = await response.json();
				let status = started;
				for (let attempt = 0; attempt < 240 && status.status !== 'completed'; attempt++) {
					assert.notEqual(status.status, 'failed', status.error);
					await new Promise((resolve) => setTimeout(resolve, 1000));
					const progress = await fetch(`${base}/api/updates/status/${started.id}`, { headers });
					assert.equal(progress.status, 200);
					status = await progress.json();
				}
				assert.equal(status.status, 'completed', status.error);
				assert.equal(status.installScheduled, false, 'QA tidak boleh menjalankan installer');
				const downloaded = await readFile(
					path.join(state, 'updates', payload.latest.version, asset.name)
				);
				assert.equal(downloaded.length, asset.size);
				assert.equal(
					createHash('sha256').update(downloaded).digest('hex'),
					process.env.RELEASE_INSTALLER_SHA256.toLowerCase()
				);
				console.log(
					`PASS updater v${version}: unduhan ${asset.name} dan SHA256 sesuai, tanpa instalasi`
				);
			}
			const anonymous = await fetch(`${base}/api/updates/latest`, { redirect: 'manual' });
			assert.equal(anonymous.status, 303, 'Updater harus meminta autentikasi');
			const loginLocation = new URL(anonymous.headers.get('location'), base);
			assert.equal(loginLocation.pathname, '/login');
			assert.equal(loginLocation.searchParams.get('redirect'), '/api/updates/latest');
		}
		console.log(
			`PASS package ${scenario}: v${version}, startup, migrasi, integrity, foreign keys, dan alur autentikasi`
		);
	} finally {
		if (server && server.exitCode === null) {
			const closed = once(server, 'exit');
			server.kill();
			await closed;
		}
		client.close();
	}
}
console.log(`Salinan QA: ${directory}`);
