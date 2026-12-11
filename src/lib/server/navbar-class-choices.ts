import { eq, and, asc, inArray } from 'drizzle-orm';
import { canSwitchSchoolContext, hasRole } from '$lib/user-role';
import db from './db';
import { tableAuthUserKelas, tableKelas } from './db/schema';
import { getLegacyWaliKelasIds } from './legacy-wali-kelas';
import { getAksesMapelUser } from './mapel-access';

export async function navbarClassChoices(
	user: App.Locals['user'],
	schoolId: number,
	semesterId: number | null
) {
	if (
		!user ||
		user.mustChangePassword ||
		!semesterId ||
		(user.type !== 'admin' && user.sekolahId !== schoolId)
	)
		return [];

	const wide = canSwitchSchoolContext(user);
	let classIds: number[] = [];
	if (!wide) {
		if (!hasRole(user, 'user') && user.type !== 'wali_kelas') return [];
		const [homeroomIds, assigned] = await Promise.all([
			getLegacyWaliKelasIds(user, schoolId, semesterId),
			db.query.tableAuthUserKelas.findMany({
				columns: { kelasId: true },
				where: eq(tableAuthUserKelas.authUserId, user.id),
				with: { kelas: { columns: { sekolahId: true, semesterId: true } } }
			})
		]);
		const teachingCandidates = new Set(
			assigned
				.filter(({ kelas }) => kelas?.sekolahId === schoolId && kelas.semesterId === semesterId)
				.map(({ kelasId }) => kelasId)
		);
		if (user.kelasId) teachingCandidates.add(user.kelasId);
		const teachingIds = await Promise.all(
			[...teachingCandidates]
				.filter((id) => !homeroomIds.includes(id))
				.map(async (id) => ((await getAksesMapelUser(user, id)).ids.size ? id : null))
		);
		classIds = [...homeroomIds, ...teachingIds.filter((id) => id !== null)];
		if (!classIds.length) return [];
	}
	return db.query.tableKelas.findMany({
		columns: { id: true, nama: true, fase: true },
		where: and(
			eq(tableKelas.sekolahId, schoolId),
			eq(tableKelas.semesterId, semesterId),
			wide ? undefined : inArray(tableKelas.id, classIds)
		),
		orderBy: asc(tableKelas.nama)
	});
}
