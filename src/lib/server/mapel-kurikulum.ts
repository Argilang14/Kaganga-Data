import db from '$lib/server/db';
import { ensureSchema } from '$lib/server/db/ensure-helper';
import { ensureJadwalKurikulumSchema } from '$lib/server/db/ensure-jadwal-kurikulum';
import { tableJadwalMapel, tableMapelKurikulumLink, tableMataPelajaran } from '$lib/server/db/schema';
import { getClassEducationIdentity } from '$lib/server/education-units';
import { normMapelName } from '$lib/server/dapodik';
import { and, asc, eq, inArray } from 'drizzle-orm';

type Writer = Parameters<Parameters<typeof db.transaction>[0]>[0];
const levels = {
	sd: ['sd', 'srd'],
	smp: ['smp', 'srmp'],
	sma: ['sma', 'srma']
} as const;

export async function prepareCurriculumCatalog(schoolId: number, classId: number) {
	await ensureJadwalKurikulumSchema();
	await ensureSchema('mapel-kurikulum-link', [
		`CREATE TABLE IF NOT EXISTS mapel_kurikulum_link (
			mata_pelajaran_id integer PRIMARY KEY REFERENCES mata_pelajaran(id) ON DELETE CASCADE,
			jadwal_mapel_id integer NOT NULL REFERENCES jadwal_mata_pelajaran(id) ON DELETE CASCADE
		)`
	]);
	const { jenjang } = await getClassEducationIdentity(schoolId, classId);
	return Object.values(levels).find((group) => group.some((level) => level === jenjang.toLowerCase())) ?? [];
}

export async function listCurriculumClassSubjects(
	executor: typeof db | Writer,
	schoolId: number,
	classId: number,
	level: Awaited<ReturnType<typeof prepareCurriculumCatalog>>
) {
	const catalog = await executor.select().from(tableJadwalMapel).where(and(
		eq(tableJadwalMapel.sekolahId, schoolId),
		eq(tableJadwalMapel.aktif, true),
		inArray(tableJadwalMapel.kategori, ['akademik', 'muatan_lokal']),
		inArray(tableJadwalMapel.jenjang, ['semua', ...level])
	)).orderBy(asc(tableJadwalMapel.nama));
	const current = await executor.select({
		id: tableMataPelajaran.id,
		nama: tableMataPelajaran.nama,
		kode: tableMataPelajaran.kode,
		masterId: tableMapelKurikulumLink.jadwalMapelId
	}).from(tableMataPelajaran).leftJoin(tableMapelKurikulumLink,
		eq(tableMapelKurikulumLink.mataPelajaranId, tableMataPelajaran.id))
		.where(eq(tableMataPelajaran.kelasId, classId));

	return catalog.flatMap((master) => {
		if (current.some((row) => row.masterId === master.id)) return [];
		const name = normMapelName(master.nama);
		const code = master.kode.trim().toLowerCase();
		const candidates = current.filter((row) =>
			normMapelName(row.nama) === name || row.kode?.trim().toLowerCase() === code
		);
		const [candidate] = candidates;
		const safeMatch = candidates.length === 1 && candidate.masterId == null &&
			normMapelName(candidate.nama) === name &&
			(!candidate.kode?.trim() || candidate.kode.trim().toLowerCase() === code) &&
			catalog.filter((entry) => normMapelName(entry.nama) === name).length === 1;
		return [{
			id: master.id,
			nama: master.nama,
			kode: master.kode,
			kategori: master.kategori,
			existingId: safeMatch ? candidate.id : null,
			needsReview: candidates.length > 0 && !safeMatch
		}];
	});
}
