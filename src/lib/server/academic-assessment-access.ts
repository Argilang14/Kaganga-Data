import { error } from '@sveltejs/kit';
import { schoolWideAcademic, hasRole } from '$lib/user-role';
import { getLegacyWaliKelasIds } from './legacy-wali-kelas';
import { canAccessExportClass } from './class-export-access';
import { getAksesMapelUser } from './mapel-access';
import db from './db';
import { activeMuridSql } from './murid-query';

export async function canManageClassAcademics(user: App.Locals['user'], schoolId: number, classId: number) {
	if (!user) return false;
	if (!schoolWideAcademic(user)) return (await getLegacyWaliKelasIds(user, schoolId)).includes(classId);
	return canAccessExportClass(user, schoolId, classId, { schoolWide: true, includeGuardians: false });
}

export async function assertClassGradeOverviewAccess(locals: App.Locals, classId: number) {
	const { user, sekolah } = locals;
	if (!sekolah || !(await canManageClassAcademics(user, sekolah.id, classId)))
		error(403, 'Akses akademik kelas ini hanya tersedia untuk pengelola akademik dan wali kelasnya.');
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
	subjectId?: number
) {
	const { user, sekolah } = locals;
	if (!user || !sekolah || !classId)
		error(403, 'Kelas berada di luar penugasan penilaian akademik.');
	if (subjectId) {
		const subject = await assertAcademicSubjectAccess(locals, subjectId);
		if (subject.kelasId !== classId) error(403, 'Mata pelajaran berada di luar kelas murid.');
	} else if (!(await canManageClassAcademics(user, sekolah.id, classId))) {
		error(403, 'Mata pelajaran penugasan wajib dipilih.');
	}
	const active = await db.$client.execute({
		sql: `SELECT m.id FROM murid m JOIN kelas k ON k.id=m.kelas_id JOIN semester s ON s.id=m.semester_id JOIN tahun_ajaran t ON t.id=s.tahun_ajaran_id WHERE m.id=? AND m.sekolah_id=? AND k.id=? AND k.semester_id=m.semester_id AND s.is_aktif=1 AND t.is_aktif=1 AND ${activeMuridSql('m')}`,
		args: [studentId, sekolah.id, classId]
	});
	if (!active.rows.length)
		error(409, 'Murid belum berada pada kelas dan periode aktif. Muat ulang halaman.');
}
