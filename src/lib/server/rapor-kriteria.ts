import { eq } from 'drizzle-orm';
import { DEFAULT_RAPOR_CRITERIA } from '$lib/rapor-params';
import db from '$lib/server/db';
import { ensureSchema } from '$lib/server/db/ensure-helper';
import { tableKelasRaporKriteria, tableSekolah } from '$lib/server/db/schema';

export function schoolRaporCriteria(
	sekolah: Pick<typeof tableSekolah.$inferSelect, 'raporKriteriaCukup' | 'raporKriteriaBaik'>
) {
	return {
		kritCukup: sekolah.raporKriteriaCukup ?? DEFAULT_RAPOR_CRITERIA.kritCukup,
		kritBaik: sekolah.raporKriteriaBaik ?? DEFAULT_RAPOR_CRITERIA.kritBaik
	};
}

export function ensureClassRaporCriteria() {
	return ensureSchema('kelas_rapor_kriteria', [
		`CREATE TABLE IF NOT EXISTS kelas_rapor_kriteria (
			kelas_id INTEGER PRIMARY KEY NOT NULL REFERENCES kelas(id) ON DELETE CASCADE,
			krit_cukup INTEGER NOT NULL,
			krit_baik INTEGER NOT NULL
		)`
	]);
}

export async function readClassRaporCriteria(kelasId: number) {
	await ensureClassRaporCriteria();
	return db.query.tableKelasRaporKriteria.findFirst({
		columns: { kritCukup: true, kritBaik: true },
		where: eq(tableKelasRaporKriteria.kelasId, kelasId)
	});
}
