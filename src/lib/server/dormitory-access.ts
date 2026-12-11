import { canSwitchSchoolContext, hasRole, schoolWideDorm } from '$lib/user-role';
import { error, type Cookies } from '@sveltejs/kit';
import db from './db';
import { ensureDormitorySchema } from './db/ensure-dormitory';
import { canDorm, dormId, dormToday, type DormRoom } from '$lib/dormitory';
import { hasSchoolWideAttendanceStudentAccess } from '$lib/attendance-access';
import { resolveSekolahAcademicContext } from './db/academic';
import { activeMuridSql } from './murid-query';

export const dormCookie = 'active-kamar-id';
export async function dormRooms(
	locals: App.Locals,
	{ attendance = false, includeDeleted = false, currentPrint = false, switcher = false } = {}
): Promise<DormRoom[]> {
	const { user, sekolah } = locals;
	if (
		!sekolah ||
		!user ||
		user.mustChangePassword ||
		(user.type !== 'admin' && user.sekolahId !== sekolah.id)
	)
		return [];
	const wideAttendance = attendance && hasSchoolWideAttendanceStudentAccess(user, sekolah.id);
	const wideSwitcher = switcher && canSwitchSchoolContext(user);
	if (
		switcher
			? !wideSwitcher && !hasRole(user, 'wali_asrama', 'wali_asuh')
			: !wideAttendance && !canDorm(user, 'lihat')
	)
		return [];
	await ensureDormitorySchema();
	const academic = await resolveSekolahAcademicContext(sekolah.id);
	if (
		(currentPrint || switcher) &&
		!academic.tahunAjaranList.some(
			(year) =>
				year.isAktif &&
				year.semester.some(
					(semester) => semester.isAktif && semester.id === academic.activeSemesterId
				)
		)
	)
		return [];
	const wide = switcher ? wideSwitcher : schoolWideDorm(user) || wideAttendance;
	const employee = user.pegawaiId ?? -1;
	const today = dormToday();
	const result = await db.$client.execute({
		sql: `SELECT k.id,k.asrama_id AS asramaId,g.nama AS asrama,k.nama,g.kategori,
	 k.kapasitas,k.aktif*g.aktif AS aktif,k.versi,
	 (SELECT COUNT(*) FROM asrama_penempatan p WHERE p.kamar_id=k.id AND p.selesai IS NULL) AS penghuni,
	 (SELECT e.nama FROM asrama_penugasan w JOIN pegawai e ON e.id=w.pegawai_id
	 WHERE w.kamar_id=k.id AND w.peran='utama' AND w.selesai IS NULL) AS wali
	 FROM asrama_kamar k JOIN asrama g ON g.id=k.asrama_id WHERE k.sekolah_id=? ${includeDeleted ? '' : 'AND k.deleted_at IS NULL AND g.deleted_at IS NULL AND g.semester_id=?'}
	 ${currentPrint || switcher ? 'AND k.aktif=1 AND g.aktif=1' : ''} AND (
	 ?=1 OR (?=1 AND EXISTS(SELECT 1 FROM asrama_penugasan w JOIN pegawai e ON e.id=w.pegawai_id
	 WHERE w.kamar_id=k.id AND w.sekolah_id=k.sekolah_id AND e.sekolah_id=k.sekolah_id AND w.pegawai_id=? AND e.status='aktif' AND w.mulai<=? AND w.selesai IS NULL))
	 OR (?=1 AND EXISTS(SELECT 1 FROM asrama_penempatan p JOIN murid_identity_link mi
	 ON mi.identity_uid=p.identity_uid AND mi.sekolah_id=p.sekolah_id JOIN murid m ON m.id=mi.murid_id
	 JOIN pegawai e ON e.id=? AND e.sekolah_id=m.sekolah_id AND e.status='aktif'
	 WHERE p.kamar_id=k.id AND p.sekolah_id=k.sekolah_id AND m.sekolah_id=k.sekolah_id AND p.mulai<=? AND p.selesai IS NULL AND m.wali_asuh_pegawai_id=e.id
	 ${switcher ? 'AND m.semester_id=g.semester_id AND ' + activeMuridSql('m') : ''} AND EXISTS(SELECT 1 FROM semester s JOIN tahun_ajaran t ON t.id=s.tahun_ajaran_id WHERE s.id=m.semester_id AND s.is_aktif=1 AND t.is_aktif=1))))
	 ORDER BY g.nama,k.nama`,
		args: [
			sekolah.id,
			...(includeDeleted ? [] : [academic.activeSemesterId ?? 0]),
			wide ? 1 : 0,
			!switcher || hasRole(user, 'wali_asrama') ? 1 : 0,
			employee,
			today,
			hasRole(user, 'wali_asuh') ? 1 : 0,
			employee,
			today
		]
	});
	return result.rows as unknown as DormRoom[];
}
export async function dormView(
	locals: App.Locals,
	params: URLSearchParams,
	cookies?: Cookies,
	{ attendance = false, includeDeleted = false, currentPrint = false } = {}
) {
	const rooms = await dormRooms(locals, { attendance, includeDeleted, currentPrint });
	const supplied = params.get('kamar_id');
	let id = 0;
	try {
		id = dormId(supplied ?? cookies?.get(dormCookie) ?? '0', true);
	} catch {
		if (supplied !== null) error(400, 'Pilihan kamar tidak valid.');
	}
	const room = rooms.find((room) => room.id === id) ?? null;
	if (id && !room && supplied !== null && !currentPrint)
		error(403, 'Kamar tidak ditemukan atau di luar penugasan.');
	return { rooms, room, date: dormToday() };
}
