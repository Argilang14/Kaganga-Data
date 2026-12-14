import { error } from '@sveltejs/kit';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { isEkstrakurikulerNilaiKategori } from '$lib/ekstrakurikuler';
import { isNilaiKategori, sanitizeDimensionList } from '$lib/kokurikuler';
import { isPapbSubject, matchesPapbVariant, papbVariantKey } from '$lib/papb';
import { schoolWideAcademic, hasRole } from '$lib/user-role';
import { raporSubjectApplies } from '../../routes/cetak/rapor/preview-data';
import db from './db';
import { ensureAsesmenFormatifSchema } from './db/ensure-asesmen-formatif';
import { ensureAsesmenSumatifSchema } from './db/ensure-asesmen-sumatif';
import { ensureAsesmenKokurikulerSchema } from './db/ensure-asesmen-kokurikuler';
import { ensureAsesmenEkstrakurikulerSchema } from './db/ensure-asesmen-ekstrakurikuler';
import { tableKelas, tableMurid, tablePegawai } from './db/schema';
import { getLegacyWaliKelasIds } from './legacy-wali-kelas';
import { getAksesMapelUser } from './mapel-access';
import { activeMuridFilter } from './murid-query';

type Student = { id: number; nama: string };

function completion(students: Student[], isFilled: (id: number) => boolean) {
	const missing = students.filter(({ id }) => !isFilled(id)).map(({ nama }) => nama);
	return { filled: students.length - missing.length, total: students.length, missing };
}

function status(total: number, complete: boolean, started: boolean) {
	if (!total) return 'Tanpa peserta';
	if (complete) return 'Lengkap';
	return started ? 'Perlu dilengkapi' : 'Belum diisi';
}

function validScore(value: number | null) {
	return value !== null && Number.isFinite(value) && value >= 0 && value <= 100;
}

export async function loadReportCompletion(
	locals: App.Locals,
	classId: number,
	semesterId: number,
	period: 'rts' | 'ras'
) {
	const { user, sekolah } = locals;
	if (!user || !sekolah) error(403, 'Pilih sekolah sesuai penugasan akun.');
	const schoolId = sekolah.id;
	if (!schoolWideAcademic(user) && user.sekolahId !== schoolId)
		error(403, 'Kelas berada di luar sekolah penugasan akun.');

	const kelas = await db.query.tableKelas.findFirst({
		columns: { id: true },
		where: and(
			eq(tableKelas.id, classId),
			eq(tableKelas.sekolahId, schoolId),
			eq(tableKelas.semesterId, semesterId)
		)
	});
	if (!kelas) error(403, 'Pilih kelas pada semester aktif.');

	const allSubjects =
		schoolWideAcademic(user) ||
		(await getLegacyWaliKelasIds(user, schoolId, semesterId)).includes(classId);
	const allowed =
		!allSubjects && (hasRole(user, 'user') || user.type === 'wali_kelas')
			? (await getAksesMapelUser(user, classId)).ids
			: new Set<number>();
	if (!allSubjects && !allowed.size) error(403, 'Kelas berada di luar penugasan akun.');

	const students = await db.query.tableMurid.findMany({
		columns: { id: true, nama: true, agama: true },
		where: and(
			eq(tableMurid.kelasId, classId),
			eq(tableMurid.sekolahId, schoolId),
			eq(tableMurid.semesterId, semesterId),
			activeMuridFilter()
		),
		orderBy: asc(tableMurid.nama)
	});
	const studentIds = students.map(({ id }) => id);
	await ensureAsesmenFormatifSchema();
	await ensureAsesmenSumatifSchema();

	const subjects = await db.query.tableMataPelajaran.findMany({
		columns: { id: true, nama: true, pengampuId: true },
		where: (m, { and, eq, inArray }) =>
			and(eq(m.kelasId, classId), allSubjects ? undefined : inArray(m.id, [...allowed])),
		with: {
			authUsers: {
				columns: {},
				with: {
					authUser: {
						columns: { sekolahId: true },
						with: { pegawai: { columns: { nama: true, sekolahId: true, status: true } } }
					}
				}
			},
			tujuanPembelajaran: { columns: { id: true, lingkupMateri: true, deskripsi: true } },
			asesmenFormatif: {
				columns: { muridId: true, tujuanPembelajaranId: true },
				where: (row, { inArray }) => inArray(row.muridId, studentIds)
			},
			asesmenSumatif: {
				columns: { muridId: true, nilaiAkhir: true, nilaiAkhirRts: true },
				where: (row, { inArray }) => inArray(row.muridId, studentIds)
			},
			asesmenSumatifTujuan: {
				columns: { muridId: true, tujuanPembelajaranId: true, nilai: true },
				where: (row, { inArray }) => inArray(row.muridId, studentIds)
			}
		},
		orderBy: (m, { asc }) => asc(m.nama)
	});
	const teacherIds = [...new Set(subjects.flatMap(({ pengampuId }) => pengampuId ?? []))];
	const teachers = teacherIds.length
		? await db.query.tablePegawai.findMany({
				columns: { id: true, nama: true },
				where: and(eq(tablePegawai.sekolahId, schoolId), inArray(tablePegawai.id, teacherIds))
			})
		: [];
	const teacherNames = new Map(teachers.map(({ id, nama }) => [id, nama]));

	const intrakurikuler = subjects.map((subject) => {
		const papb = isPapbSubject(subject.nama);
		const peserta = students.filter(({ agama }) =>
			papb ? matchesPapbVariant(subject.nama, agama) : raporSubjectApplies(subject.nama, agama)
		);
		const assignedNames = subject.authUsers.flatMap(({ authUser }) => {
			const employee = authUser?.pegawai;
			return authUser?.sekolahId === schoolId &&
				employee?.sekolahId === schoolId &&
				employee.status === 'aktif'
				? [employee.nama]
				: [];
		});
		const lm = new Set(
			subject.tujuanPembelajaran
				.map((tp) => tp.lingkupMateri.trim().toLocaleLowerCase('id'))
				.filter(Boolean)
		).size;
		const tpIds = new Set(
			subject.tujuanPembelajaran.filter((tp) => tp.deskripsi.trim()).map(({ id }) => id)
		);
		const formatifIds = new Set(
			subject.asesmenFormatif
				.filter((row) => tpIds.has(row.tujuanPembelajaranId))
				.map((row) => row.muridId)
		);
		const finalIds = new Set(
			subject.asesmenSumatif
				.filter((row) => validScore(period === 'rts' ? row.nilaiAkhirRts : row.nilaiAkhir))
				.map((row) => row.muridId)
		);
		const descriptionIds = new Set(
			subject.asesmenSumatifTujuan
				.filter((row) => tpIds.has(row.tujuanPembelajaranId) && validScore(row.nilai))
				.map((row) => row.muridId)
		);

		const formatif = completion(peserta, (id) => formatifIds.has(id));
		const nilai = completion(peserta, (id) => finalIds.has(id));
		const deskripsi = completion(peserta, (id) => descriptionIds.has(id));
		return {
			id: subject.id,
			nama: subject.nama,
			guru:
				teacherNames.get(subject.pengampuId ?? 0) ??
				([...new Set(assignedNames)].join(', ') || null),
			lm,
			tp: tpIds.size,
			formatif,
			nilai,
			deskripsi,
			status:
				papb && !papbVariantKey(subject.nama)
					? 'Periksa varian PAPB'
					: status(
							peserta.length,
							lm > 0 && tpIds.size > 0 && !nilai.missing.length && !deskripsi.missing.length,
							Boolean(lm || tpIds.size || formatif.filled || nilai.filled || deskripsi.filled)
						)
		};
	});

	const [kokurikuler, ekstrakurikuler] = allSubjects
		? await Promise.all([
				kokurikulerCompletion(classId, students),
				ekstrakurikulerCompletion(classId, students)
			])
		: [[], []];
	return { intrakurikuler, kokurikuler, ekstrakurikuler };
}

async function kokurikulerCompletion(classId: number, students: Student[]) {
	const activities = await db.query.tableKokurikuler.findMany({
		columns: { id: true, kode: true, tujuan: true, dimensi: true },
		where: (row, { eq }) => eq(row.kelasId, classId),
		orderBy: (row, { asc }) => asc(row.kode)
	});
	if (!activities.length) return [];
	await ensureAsesmenKokurikulerSchema();
	const scores = await db.query.tableAsesmenKokurikuler.findMany({
		columns: { kokurikulerId: true, muridId: true, dimensi: true, kategori: true },
		where: (row, { and, inArray }) =>
			and(
				inArray(
					row.kokurikulerId,
					activities.map(({ id }) => id)
				),
				inArray(
					row.muridId,
					students.map(({ id }) => id)
				)
			)
	});
	return activities.map(({ id, kode, tujuan, dimensi }) => {
		const dimensions = sanitizeDimensionList(dimensi);
		const valid = scores.filter((row) => row.kokurikulerId === id && isNilaiKategori(row.kategori));
		const filled = new Set(valid.map((row) => `${row.muridId}:${row.dimensi}`));
		const nilai = completion(
			students,
			(muridId) =>
				dimensions.length > 0 && dimensions.every((key) => filled.has(`${muridId}:${key}`))
		);
		return {
			id,
			nama: kode,
			tujuan,
			aspek: dimensions.length,
			nilai,
			status: status(
				nilai.total,
				!nilai.missing.length,
				dimensions.some((key) => valid.some((row) => row.dimensi === key))
			)
		};
	});
}

async function ekstrakurikulerCompletion(classId: number, students: Student[]) {
	const activities = await db.query.tableEkstrakurikuler.findMany({
		columns: { id: true, nama: true },
		where: (row, { eq }) => eq(row.kelasId, classId),
		orderBy: (row, { asc }) => asc(row.nama),
		with: { tujuan: { columns: { id: true, deskripsi: true } } }
	});
	if (!activities.length) return [];
	await ensureAsesmenEkstrakurikulerSchema();
	const ids = activities.map(({ id }) => id);
	const studentIds = students.map(({ id }) => id);
	const [scores, participants] = await Promise.all([
		db.query.tableAsesmenEkstrakurikuler.findMany({
			columns: { ekstrakurikulerId: true, muridId: true, tujuanId: true, kategori: true },
			where: (row, { and, inArray }) =>
				and(inArray(row.ekstrakurikulerId, ids), inArray(row.muridId, studentIds))
		}),
		db.query.tableMuridEkstrakurikuler.findMany({
			columns: { ekstrakurikulerId: true, muridId: true, nilaiKosong: true },
			where: (row, { and, inArray }) =>
				and(inArray(row.ekstrakurikulerId, ids), inArray(row.muridId, studentIds))
		})
	]);
	return activities.map(({ id, nama, tujuan }) => {
		const tpIds = tujuan.filter((tp) => tp.deskripsi.trim()).map((tp) => tp.id);
		const registered = participants.filter((row) => row.ekstrakurikulerId === id);
		const records = scores.filter((row) => row.ekstrakurikulerId === id);
		const memberIds = new Set([...registered, ...records].map((row) => row.muridId));
		const empty = new Set(registered.filter((row) => row.nilaiKosong).map((row) => row.muridId));
		const eligible = students.filter((row) => memberIds.has(row.id) && !empty.has(row.id));
		const valid = records.filter(
			(row) =>
				!empty.has(row.muridId) &&
				isEkstrakurikulerNilaiKategori(row.kategori) &&
				tpIds.includes(row.tujuanId)
		);
		const filled = new Set(valid.map((row) => `${row.muridId}:${row.tujuanId}`));
		const nilai = completion(
			eligible,
			(muridId) => tpIds.length > 0 && tpIds.every((tpId) => filled.has(`${muridId}:${tpId}`))
		);
		return {
			id,
			nama,
			aspek: tpIds.length,
			nilai,
			dikosongkan: empty.size,
			status:
				memberIds.size && !eligible.length
					? 'Dikosongkan'
					: status(nilai.total, !nilai.missing.length, valid.length > 0)
		};
	});
}
