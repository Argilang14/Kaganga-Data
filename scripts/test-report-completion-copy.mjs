import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@libsql/client';
import puppeteer from 'puppeteer-core';

const port = Number(process.env.REPORT_COMPLETION_QA_PORT || 5193);
const base = `http://127.0.0.1:${port}`;
await mkdir('tmp', { recursive: true });
const work = await mkdtemp(path.resolve('tmp/report-completion-'));
const database = path.join(work, 'database.sqlite3');
const cleanDatabase = 'dist/windows/installer-database.sqlite3';
if (existsSync(cleanDatabase)) {
	await copyFile(cleanDatabase, database);
} else {
	const setup = spawnSync(process.execPath, ['scripts/create-installer-db.mjs', database], {
		stdio: 'inherit',
		windowsHide: true
	});
	assert.equal(setup.status, 0, 'Database QA belum tersedia');
}
const db = createClient({ url: `file:${database}` });
const now = new Date().toISOString();
const add = async (table, values) => {
	const entries = Object.entries({ ...values, created_at: now });
	const result = await db.execute({
		sql: `INSERT INTO ${table} (${entries.map(([column]) => column).join(',')}) VALUES (${entries.map(() => '?').join(',')})`,
		args: entries.map(([, value]) => value)
	});
	return Number(result.lastInsertRowid);
};

let browser;
let server;
let logs = '';
try {
	const address = await add('alamat', {
		jalan: 'QA',
		desa: 'QA',
		kecamatan: 'QA',
		kabupaten: 'QA'
	});
	const principal = await add('pegawai', { nama: 'Kepala QA', nip: '', jenis: 'kepala_sekolah' });
	const school = await add('sekolah', {
		nama: 'Sekolah Kelengkapan QA',
		npsn: '90909090',
		jenjang_pendidikan: 'sma',
		alamat_id: address,
		kepala_sekolah_id: principal,
		email: 'qa@example.invalid'
	});
	const teacher = await add('pegawai', {
		sekolah_id: school,
		nama: 'Guru Geografi QA',
		nip: '',
		jenis: 'guru'
	});
	const homeroom = await add('pegawai', {
		sekolah_id: school,
		nama: 'Wali Kelas QA',
		nip: '',
		jenis: 'guru'
	});
	const year = await add('tahun_ajaran', { sekolah_id: school, nama: '2026/2027', is_aktif: 1 });
	const semester = await add('semester', {
		tahun_ajaran_id: year,
		nama: 'Semester Ganjil',
		tipe: 'ganjil',
		is_aktif: 1
	});
	const oldSemester = await add('semester', {
		tahun_ajaran_id: year,
		nama: 'Semester Genap',
		tipe: 'genap'
	});
	const kelas = await add('kelas', {
		sekolah_id: school,
		tahun_ajaran_id: year,
		semester_id: semester,
		nama: 'X.1 QA',
		fase: 'E',
		wali_kelas_id: homeroom
	});
	const anotherClass = await add('kelas', {
		sekolah_id: school,
		tahun_ajaran_id: year,
		semester_id: semester,
		nama: 'X.2 QA',
		fase: 'E'
	});
	const oldClass = await add('kelas', {
		sekolah_id: school,
		tahun_ajaran_id: year,
		semester_id: oldSemester,
		nama: 'X.1 QA Lama',
		fase: 'E'
	});
	const student = (nis, nama, agama, classId = kelas) =>
		add('murid', {
			nis,
			nisn: '',
			nama,
			agama,
			sekolah_id: school,
			semester_id: semester,
			kelas_id: classId,
			alamat_id: address,
			tempat_lahir: 'QA',
			tanggal_lahir: '2011-01-01',
			jenis_kelamin: 'L',
			pendidikan_sebelumnya: '',
			tanggal_masuk: '2026-07-13'
		});
	const andi = await student('101', 'Andi QA', 'Islam');
	const bima = await student('102', 'Bima QA', 'Katholik');
	const candra = await student('103', 'Candra QA', 'Kristen');
	await student('104', 'Doni QA', 'Islam', anotherClass);
	const subject = (nama, classId, teacherId = null) =>
		add('mata_pelajaran', {
			kelas_id: classId,
			nama,
			jenis: 'wajib',
			pengampu_id: teacherId
		});
	const geo = await subject('Geografi QA', kelas, teacher);
	const agama = await subject('Pendidikan Agama Katolik dan Budi Pekerti', kelas);
	await subject('Matematika QA', kelas);
	await subject('Sejarah QA', anotherClass);
	const tp = await add('tujuan_pembelajaran', {
		mata_pelajaran_id: geo,
		lingkup_materi: 'Peta',
		deskripsi: 'Membaca peta'
	});
	await add('tujuan_pembelajaran', {
		mata_pelajaran_id: geo,
		lingkup_materi: 'Peta',
		deskripsi: 'Menjelaskan skala'
	});
	await add('asesmen_formatif', {
		murid_id: andi,
		mata_pelajaran_id: geo,
		tujuan_pembelajaran_id: tp,
		tuntas: 0
	});
	await add('asesmen_sumatif', {
		murid_id: andi,
		mata_pelajaran_id: geo,
		nilai_akhir: 0,
		nilai_akhir_rts: 72
	});
	await add('asesmen_sumatif', {
		murid_id: bima,
		mata_pelajaran_id: geo,
		nilai_akhir: null,
		nilai_akhir_rts: 88
	});
	await add('asesmen_sumatif_tujuan', {
		murid_id: andi,
		mata_pelajaran_id: geo,
		tujuan_pembelajaran_id: tp,
		nilai: 0
	});
	const koku = await add('kokurikuler', {
		kelas_id: kelas,
		kode: 'Proyek QA',
		dimensi: '["kemandirian","kolaborasi"]',
		tujuan: 'Proyek bersama'
	});
	await add('asesmen_kokurikuler', {
		kokurikuler_id: koku,
		murid_id: andi,
		dimensi: 'kemandirian',
		kategori: 'baik'
	});
	await add('asesmen_kokurikuler', {
		kokurikuler_id: koku,
		murid_id: bima,
		dimensi: 'kemandirian',
		kategori: 'baik'
	});
	await add('asesmen_kokurikuler', {
		kokurikuler_id: koku,
		murid_id: bima,
		dimensi: 'kolaborasi',
		kategori: 'baik'
	});
	const extra = await add('ekstrakurikuler', { kelas_id: kelas, nama: 'Pramuka QA' });
	const extraTp = await add('ekstrakurikuler_tujuan', {
		ekstrakurikuler_id: extra,
		deskripsi: 'Tali temali'
	});
	await add('murid_ekstrakurikuler', {
		ekstrakurikuler_id: extra,
		murid_id: bima,
		nilai_kosong: 0
	});
	await add('murid_ekstrakurikuler', {
		ekstrakurikuler_id: extra,
		murid_id: candra,
		nilai_kosong: 1
	});
	await add('asesmen_ekstrakurikuler', {
		ekstrakurikuler_id: extra,
		murid_id: andi,
		tujuan_id: extraTp,
		kategori: 'baik'
	});

	const account = (username, role, pegawai_id, kelas_id) =>
		add('auth_user', {
			username,
			username_normalized: username,
			password_hash: 'qa-only',
			password_salt: 'qa-only',
			type: 'user',
			roles: JSON.stringify([role]),
			sekolah_id: school,
			pegawai_id,
			kelas_id
		});
	const teacherUser = await account('qa-mapel', 'user', teacher, kelas);
	const homeroomUser = await account('qa-wali-kelas', 'user', homeroom, kelas);
	const outsider = await account(
		'qa-dorm',
		'wali_asuh',
		await add('pegawai', {
			sekolah_id: school,
			nama: 'Wali Asuh QA',
			nip: '',
			jenis: 'wali_asuh'
		}),
		null
	);
	await add('auth_user_mata_pelajaran', { auth_user_id: teacherUser, mata_pelajaran_id: geo });
	await add('auth_user_mata_pelajaran', { auth_user_id: teacherUser, mata_pelajaran_id: agama });
	await db.execute("UPDATE auth_user SET must_change_password=0 WHERE type='admin'");
	const admin = Number(
		(await db.execute("SELECT id FROM auth_user WHERE type='admin' LIMIT 1")).rows[0].id
	);

	async function session(user_id) {
		const token = randomBytes(32).toString('base64url');
		await add('auth_session', {
			user_id,
			token_hash: createHash('sha256').update(token).digest('hex'),
			expires_at: new Date(Date.now() + 1_200_000).toISOString()
		});
		return token;
	}

	const [adminSession, teacherSession, homeroomSession, outsiderSession] = await Promise.all(
		[admin, teacherUser, homeroomUser, outsider].map(session)
	);
	server = spawn(process.execPath, ['build/index.js'], {
		env: {
			...process.env,
			HOST: '127.0.0.1',
			PORT: String(port),
			ORIGIN: base,
			DB_URL: `file:${database}`,
			KAGANGA_DATA_DIR: work,
			NODE_ENV: 'production'
		},
		windowsHide: true
	});
	server.stdout.on('data', (chunk) => (logs += chunk));
	server.stderr.on('data', (chunk) => (logs += chunk));
	let ready = false;
	for (let attempt = 0; attempt < 60 && server.exitCode === null; attempt++) {
		try {
			ready = (await fetch(base + '/login')).ok;
		} catch {}
		if (ready) break;
		await delay(500);
	}
	assert.ok(ready, 'QA server failed to start');

	const request = (token, params = '') =>
		fetch(base + '/kelengkapan-rapor' + params, {
			headers: {
				cookie: `rapkumer-session=${token}; active-sekolah-id=${school}; active-kelas-id=${kelas}`
			},
			redirect: 'manual'
		});
	assert.equal((await request(teacherSession, `?kelas_id=${anotherClass}`)).status, 403);
	assert.equal((await request(adminSession, `?kelas_id=${oldClass}`)).status, 403);
	assert.equal((await request(outsiderSession)).status, 403);
	assert.equal((await request(homeroomSession)).status, 200);

	const executablePath = [
		process.env.PUPPETEER_EXECUTABLE_PATH,
		'C:/Program Files/Google/Chrome/Application/chrome.exe',
		'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
	].find((file) => file && existsSync(file));
	browser = await puppeteer.launch({ executablePath, headless: true });
	const page = await browser.newPage();
	const errors = [];
	page.on('pageerror', (cause) => errors.push(cause.message));
	const open = async (token, params = '') => {
		await browser.setCookie(
			{ name: 'rapkumer-session', value: token, url: base },
			{ name: 'active-sekolah-id', value: String(school), url: base },
			{ name: 'active-kelas-id', value: String(kelas), url: base }
		);
		assert.equal(
			(
				await page.goto(base + '/kelengkapan-rapor' + params, { waitUntil: 'networkidle0' })
			).status(),
			200
		);
	};
	const row = (name) =>
		page.$$eval(
			'tbody tr',
			(rows, name) => {
				return [
					...(rows.find((row) => row.querySelector('th')?.innerText.includes(name))?.cells ?? [])
				].map((cell) => cell.innerText.trim());
			},
			name
		);

	await page.setViewport({ width: 1440, height: 950 });
	await open(adminSession);
	await page.waitForSelector('a[href="/kelengkapan-rapor"]');
	assert.deepEqual(await row('Geografi QA'), [
		'Geografi QA',
		'Guru Geografi QA',
		'1',
		'2',
		'1/3',
		'1/3',
		'1/3',
		'Perlu dilengkapi'
	]);
	assert.deepEqual((await row('Pendidikan Agama Katolik')).slice(4, 7), ['0/1', '0/1', '0/1']);
	assert.deepEqual((await row('Proyek QA')).slice(1), ['2', '1/3', 'Perlu dilengkapi']);
	assert.deepEqual((await row('Pramuka QA')).slice(1), ['1', '1/2', '1', 'Perlu dilengkapi']);
	await page.screenshot({ path: path.join(work, 'desktop.png'), fullPage: true });

	await page.click('button[aria-label="Geografi QA, Nilai Akhir: 2 murid belum lengkap"]');
	await page.waitForSelector('dialog[open]');
	assert.deepEqual(
		await page.$$eval('dialog[open] li', (items) => items.map((item) => item.textContent)),
		['Bima QA', 'Candra QA']
	);
	await page.keyboard.press('Escape');
	await page.waitForSelector('dialog[open]', { hidden: true });
	await page.click('a[href="?periode=rts"]');
	await page.waitForFunction(() => new URL(location.href).searchParams.get('periode') === 'rts');
	assert.equal((await row('Geografi QA'))[5], '2/3');

	// Switch to X.2 through the same class selector the user uses.
	await page.click('button[aria-label^="Pilih kelas atau asrama"]');
	await page.locator('::-p-text(Pindah Kelas)').click();
	const nextClass = `a[href="/kelengkapan-rapor?periode=rts&kelas_id=${anotherClass}"]`;
	await page.waitForSelector(nextClass, { visible: true });
	await page.click(nextClass);
	await page.waitForFunction(() =>
		document
			.querySelector('section[aria-label="Intrakurikuler"]')
			?.textContent.includes('Sejarah QA')
	);
	assert.deepEqual(await row('Geografi QA'), []);
	assert.equal(await page.$('section[aria-label="Kokurikuler"]'), null);
	assert.equal(await page.$('section[aria-label="Ekstrakurikuler"]'), null);

	await open(teacherSession);
	assert.equal(await page.$('section[aria-label="Ekstrakurikuler"]'), null);
	assert.deepEqual(await row('Matematika QA'), []);
	assert.equal((await row('Geografi QA'))[0], 'Geografi QA');
	for (const width of [768, 390]) {
		await page.setViewport({ width, height: 900 });
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		await page.screenshot({ path: path.join(work, `width-${width}.png`), fullPage: true });
	}
	assert.deepEqual(errors, []);
	console.log(
		'PASS: navbar class switch, optional sections, RTS/RAS, PAPB, zero scores, student drill-down, scoped roles, and responsive table.'
	);
	console.log('QA artifacts:', work);
} catch (cause) {
	console.error(logs.slice(-3200));
	console.error('QA artifacts:', work);
	throw cause;
} finally {
	await browser?.close();
	if (server && server.exitCode === null) {
		const exited = once(server, 'exit');
		server.kill();
		await exited;
	}
	db.close();
}
