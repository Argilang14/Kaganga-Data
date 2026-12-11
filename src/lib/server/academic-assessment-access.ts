import { error } from '@sveltejs/kit';
import { schoolWideAcademic, hasRole } from '$lib/user-role';
import { getLegacyWaliKelasIds } from './legacy-wali-kelas';
import { canAccessExportClass } from './class-export-access';
import { getAksesMapelUser } from './mapel-access';
import db from './db';
import { activeMuridSql } from './murid-query';
import { isPapbSubject, matchesPapbVariant } from '$lib/papb';

type ClassActivity = 'kokurikuler' | 'ekstrakurikuler';

export async function canManageClassAcademics(
	user: App.Locals['user'], schoolId: number, classId: number, activity?: ClassActivity
) {
	if (!user) return false;
	if (schoolWideAcademic(user))
		return canAccessExportClass(user, schoolId, classId, { includeGuardians: false });
	if ((await getLegacyWaliKelasIds(user, schoolId)).includes(classId)) return true;

	const teacherKokurikuler = activity === 'kokurikuler' && hasRole(user, 'user');
	const kesiswaanEkstra = activity === 'ekstrakurikuler' && hasRole(user, 'waka_kesiswaan');
	if (user.sekolahId !== schoolId || (!teacherKokurikuler && !kesiswaanEkstra)) return false;
	const kelas = Number.isSafeInteger(classId) && classId > 0
		? await db.query.tableKelas.findFirst({
				columns: { id: true },
				where: (k, { and, eq }) => and(eq(k.id, classId), eq(k.sekolahId, schoolId)),
				with: {
					semester: { columns: { isAktif: true } },
					tahunAjaran: { columns: { isAktif: true } }
				}
			})
		: null;
	if (!kelas?.semester?.isAktif || !kelas.tahunAjaran?.isAktif) return false;
	return kesiswaanEkstra || canAccessExportClass(user, schoolId, classId, {
		schoolWide: false, includeGuardians: false, includeLegacyTeaching: true
	});
}

export async function assertClassGradeOverviewAccess(
	locals: App.Locals, classId: number, activity?: ClassActivity
) {
	const { user, sekolah } = locals;
	if (!sekolah || !(await canManageClassAcademics(user, sekolah.id, classId, activity)))
		error(403, 'Kelas berada di luar cakupan akses akademik akun ini.');
}

export async function assertAcademicSubjectAccess(locals: App.Locals, subjectId: number) {
	const { user, sekolah } = locals;
	if (!user || !sekolah || !Number.isSafeInteger(subjectId) || subjectId <= 0)
		error(403, 'Mata pelajaran berada di luar penugasan akun.');
	const subject = await db.query.tableMataPelajaran.findFirst({
		where: (m, { eq }) => eq(m.id, subjectId),
		with: { kelas: true }
	});
	if (!subject || subject.kelas.sekolahId !== sekolah.id)
		error(403, 'Mata pelajaran berada di luar penugasan akun.');
	if (
		!schoolWideAcademic(user) &&
		!(await getLegacyWaliKelasIds(user, sekolah.id)).includes(subject.kelasId)
	) {
		if (!hasRole(user, 'user') || !(await getAksesMapelUser(user, subject.kelasId)).ids.has(subject.id))
			error(403, 'Mata pelajaran berada di luar penugasan akun.');
	}
	return subject;
}

export async function assertAcademicAssessmentAccess(
	locals: App.Locals,
	studentId: number,
	classId: number | null,
	subjectId?: number | ClassActivity
) {
	const { user, sekolah } = locals;
	if (!user || !sekolah || !classId)
		error(403, 'Kelas berada di luar penugasan penilaian akademik.');
	let subjectName: string | undefined;
	if (typeof subjectId === 'number') {
		const subject = await assertAcademicSubjectAccess(locals, subjectId);
		if (subject.kelasId !== classId) error(403, 'Mata pelajaran berada di luar kelas murid.');
		subjectName = subject.nama;
	} else if (!(await canManageClassAcademics(user, sekolah.id, classId, subjectId))) {
		error(403, 'Penilaian ini berada di luar cakupan penugasan akun.');
	}
	const active = await db.$client.execute({
		sql: `SELECT m.agama FROM murid m JOIN kelas k ON k.id=m.kelas_id JOIN semester s ON s.id=m.semester_id JOIN tahun_ajaran t ON t.id=s.tahun_ajaran_id WHERE m.id=? AND m.sekolah_id=? AND k.id=? AND k.semester_id=m.semester_id AND s.is_aktif=1 AND t.is_aktif=1 AND ${activeMuridSql('m')}`,
		args: [studentId, sekolah.id, classId]
	});
	if (!active.rows.length)
		error(409, 'Murid belum berada pada kelas dan periode aktif. Muat ulang halaman.');
	if (isPapbSubject(subjectName) && !matchesPapbVariant(subjectName, String(active.rows[0].agama ?? '')))
		error(403, 'Pilih varian PAPB yang sesuai dengan agama murid di Data Peserta Didik.');
}
