import { error, fail, isHttpError, type RequestEvent } from '@sveltejs/kit';
import { and, eq, isNull } from 'drizzle-orm';
import db from './db';
import {
	tableAsramaPenempatan,
	tableKelas,
	tableMurid,
	tableMuridLifecycle,
	tableMuridPerpindahanKelas,
	tableSemester,
	tableTahunAjaran
} from './db/schema';
import { ensureDormitorySchema } from './db/ensure-dormitory';
import { syncMuridGovernance } from './murid-lifecycle';
import { assertMuridIdentityConsistent, linkMuridIdentity } from './murid-identity-service';
import { MuridIdentityConflictError } from './murid-identity-integrity';
import { canManageMurid } from '$lib/murid-permissions';
import {
	isClassPlacementWait,
	passiveInput,
	passiveStatusLabels,
	type PassiveStatus
} from '$lib/student-status';
import { canDorm, dormToday, dormStudentIds, DormValidationError } from '$lib/dormitory';
import { dormRooms } from './dormitory-access';
import { schoolWideDorm } from '$lib/user-role';
import { getKelasContextForUser } from './route-utils';
import { isHomeroomTeacher } from '$lib/homeroom-access';
import { getLegacyWaliKelasIds } from './legacy-wali-kelas';
import { writeAuditLog } from './audit-log';

export async function releaseStudentPlacements(
	tx: DBTransaction,
	school: number,
	id: number,
	input: { reason: PassiveStatus; date: string; notes: string },
	actor: number,
	dormRoomIds?: ReadonlySet<number>
) {
	const [student] = await tx
		.select({
			id: tableMurid.id,
			nama: tableMurid.nama,
			nis: tableMurid.nis,
			nisn: tableMurid.nisn,
			tanggalLahir: tableMurid.tanggalLahir,
			semesterId: tableMurid.semesterId,
			kelasId: tableMurid.kelasId,
			kelas: tableKelas.nama,
			semester: tableSemester.nama,
			tahun: tableTahunAjaran.nama
		})
		.from(tableMurid)
		.leftJoin(tableKelas, eq(tableKelas.id, tableMurid.kelasId))
		.innerJoin(tableSemester, eq(tableSemester.id, tableMurid.semesterId))
		.innerJoin(tableTahunAjaran, eq(tableTahunAjaran.id, tableSemester.tahunAjaranId))
		.where(and(eq(tableMurid.id, id), eq(tableMurid.sekolahId, school)));
	if (!student) error(404, 'Murid tidak ditemukan. Tidak ada perubahan.');
	const uid = await linkMuridIdentity(tx, school, student);
	await assertMuridIdentityConsistent(tx, school, uid, id);
	const lifecycle = await tx.query.tableMuridLifecycle.findFirst({
		where: and(
			eq(tableMuridLifecycle.sekolahId, school),
			eq(tableMuridLifecycle.identityKey, `uid:${uid}`)
		)
	});
	if (!lifecycle || lifecycle.needsIdentityReview || lifecycle.lastMuridId !== id)
		error(409, 'Gunakan data murid terbaru dengan identitas yang sudah diperiksa.');
	const dormOnly = input.reason === 'pindah_asrama';
	const classOnly = isClassPlacementWait(input.reason);
	if ((dormOnly || classOnly) && lifecycle.status !== 'aktif')
		error(409, 'Aktifkan kembali murid melalui Semua Murid sebelum menunggu penempatan.');

	if (!classOnly) {
		const activeDorm = and(
			eq(tableAsramaPenempatan.sekolahId, school),
			eq(tableAsramaPenempatan.identityUid, uid),
			isNull(tableAsramaPenempatan.selesai)
		);
		const dorms = await tx.query.tableAsramaPenempatan.findMany({ where: activeDorm });
		if (dormOnly && !dorms.length) error(409, 'Murid sudah tidak memiliki penempatan asrama.');
		if (dormRoomIds && dorms.some((item) => !dormRoomIds.has(item.kamarId)))
			error(403, 'Asrama murid berada di luar penugasan Anda.');
		if (dorms.some((item) => item.mulai > input.date))
			error(409, 'Tanggal perubahan lebih awal daripada penempatan asrama.');
		await tx
			.update(tableAsramaPenempatan)
			.set({
				selesai: input.date,
				selesaiAlasan: `${passiveStatusLabels[input.reason]}${input.notes ? ': ' + input.notes : ''}`,
				selesaiOleh: actor
			})
			.where(activeDorm);
	}

	if (!dormOnly) {
		await syncMuridGovernance(school, [id], undefined, {}, tx);
		if (student.kelasId)
			await tx.insert(tableMuridPerpindahanKelas).values({
				sekolahId: school,
				identityKey: `uid:${uid}`,
				muridId: id,
				kelasSnapshot: student.kelas ?? 'Kelas lama',
				semesterSnapshot: student.semester,
				tahunAjaranSnapshot: student.tahun,
				tanggal: input.date,
				alasan: input.reason,
				catatan: input.notes || null
			});
		await tx
			.update(tableMurid)
			.set({ kelasId: null, updatedAt: new Date().toISOString() })
			.where(and(eq(tableMurid.id, id), eq(tableMurid.sekolahId, school)));
	}
	return { student, lifecycle };
}

export async function setStudentPassive(
	tx: DBTransaction,
	school: number,
	id: number,
	input: { reason: PassiveStatus; date: string; notes: string },
	actor: number,
	dormRoomIds?: ReadonlySet<number>
) {
	const result = await releaseStudentPlacements(tx, school, id, input, actor, dormRoomIds);
	const reason = input.reason;
	const waiting = isClassPlacementWait(reason) ? reason : null;
	const updatedAt = new Date().toISOString();
	await tx
		.update(tableMuridLifecycle)
		.set(
			reason === 'pindah_asrama'
				? { waitingDormPlacement: 1, updatedAt }
				: {
						status: isClassPlacementWait(reason) ? 'aktif' : reason,
						placementStatus: waiting,
						tanggalStatus: input.date,
						alasan: input.notes || passiveStatusLabels[reason],
						waitingDormPlacement: waiting ? result.lifecycle.waitingDormPlacement : 0,
						updatedAt
					}
		)
		.where(eq(tableMuridLifecycle.id, result.lifecycle.id));
	return result.student;
}

export async function passivateStudents(event: RequestEvent) {
	const school = event.locals.sekolah?.id;
	if (!school || (event.locals.user?.type !== 'admin' && event.locals.user?.sekolahId !== school))
		return fail(403, { fail: 'Sekolah berada di luar penugasan Anda.' });
	const form = await event.request.formData();
	let input: ReturnType<typeof passiveInput>;
	try {
		input = passiveInput(form, dormToday());
	} catch (cause) {
		return fail(400, { fail: (cause as Error).message });
	}
	const dormOnly = input.reason === 'pindah_asrama';
	const classOnly = isClassPlacementWait(input.reason);
	const user = event.locals.user;
	if (!(dormOnly ? canDorm(user, 'penempatan') : canManageMurid(user)))
		return fail(403, {
			fail: dormOnly
				? 'Tidak memiliki izin mengubah penempatan asrama.'
				: 'Tidak memiliki izin menjadikan murid pasif.'
		});
	try {
		const ids = dormStudentIds([
			...form.getAll('muridIds'),
			...form.getAll('muridId'),
			...(event.params?.id ? [event.params.id] : [])
		]);
		await ensureDormitorySchema();
		const dormRoomIds =
			dormOnly && !schoolWideDorm(user)
				? new Set((await dormRooms(event.locals)).map((room) => room.id))
				: undefined;
		const assigned =
			!dormOnly && isHomeroomTeacher(user) ? await getLegacyWaliKelasIds(user, school) : null;
		if (!dormOnly) {
			for (const id of ids)
				if (!(await getKelasContextForUser(event.locals, event.url, String(id))).hasAccess)
					error(403, 'Murid berada di luar kelas penugasan Anda.');
		}
		await db.transaction(async (tx) => {
			for (const id of ids) {
				const current = await tx.query.tableMurid.findFirst({
					where: and(eq(tableMurid.id, id), eq(tableMurid.sekolahId, school))
				});
				if (assigned && (!current?.kelasId || !assigned.includes(current.kelasId)))
					error(403, 'Penempatan kelas berubah. Muat ulang halaman.');
				const before = await setStudentPassive(tx, school, id, input, user!.id, dormRoomIds);
				await writeAuditLog(
					{
						locals: event.locals,
						request: event.request,
						action: dormOnly || classOnly ? 'update' : 'archive',
						entityType: 'murid',
						entityId: id,
						summary: `${before.nama}: ${passiveStatusLabels[input.reason]}.`,
						before,
						after: {
							...input,
							kelasId: dormOnly ? before.kelasId : null,
							...(!classOnly && { asrama: null })
						}
					},
					tx
				);
			}
		});
		return {
			message: dormOnly
				? `${ids.length} murid menunggu pindah asrama. Penempatan kelas tetap berlaku.`
				: classOnly
					? `${ids.length} murid ${passiveStatusLabels[input.reason].toLowerCase()}. Penempatan asrama tetap berlaku.`
					: `${ids.length} murid menjadi pasif. Riwayat kelas dan asrama tetap tersimpan.`
		};
	} catch (cause) {
		if (isHttpError(cause)) return fail(cause.status, { fail: cause.body.message });
		if (cause instanceof DormValidationError) return fail(400, { fail: cause.message });
		if (cause instanceof MuridIdentityConflictError) return fail(409, { fail: cause.message });
		console.error('[murid] passive transition failed', cause);
		return fail(409, {
			fail: 'Perubahan dibatalkan. Muat ulang dan periksa data penempatan murid.'
		});
	}
}
