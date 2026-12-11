import { error, json } from '@sveltejs/kit';
import { and, eq, max } from 'drizzle-orm';
import { canPrintDocument } from '$lib/role-menu-access';
import db from '$lib/server/db';
import { tableKelas, tableKelasRaporKriteria, tableMataPelajaran } from '$lib/server/db/schema';
import { canLegacyWaliKelasAccess } from '$lib/server/legacy-wali-kelas';
import {
	ensureClassRaporCriteria,
	readClassRaporCriteria,
	schoolRaporCriteria
} from '$lib/server/rapor-kriteria';
import { hasRole } from '$lib/user-role';
import type { RequestHandler } from './$types';

async function classContext(locals: App.Locals, url: URL) {
	const { sekolah, user } = locals;
	if (!user || !sekolah) error(401, 'Pilih sekolah dan masuk kembali.');
	if (!canPrintDocument(user, 'rapor')) error(403, 'Akun ini tidak memiliki akses rapor akademik.');
	const kelasId = Number(url.searchParams.get('kelas_id'));
	if (!Number.isSafeInteger(kelasId) || kelasId < 1) error(400, 'Pilih kelas terlebih dahulu.');
	const kelas = await db.query.tableKelas.findFirst({
		columns: { id: true, nama: true },
		where: and(eq(tableKelas.id, kelasId), eq(tableKelas.sekolahId, sekolah.id)),
		with: {
			tahunAjaran: { columns: { nama: true } },
			semester: { columns: { nama: true, tipe: true } }
		}
	});
	if (!kelas) error(404, 'Kelas tidak ditemukan di sekolah aktif.');
	const canEdit =
		hasRole(user, 'admin', 'kepala_sekolah', 'waka_kurikulum') ||
		(await canLegacyWaliKelasAccess(user, sekolah.id, kelasId));
	return { sekolah, kelas, kelasId, canEdit };
}

export const GET: RequestHandler = async ({ locals, url }) => {
	const { sekolah, kelas, kelasId, canEdit } = await classContext(locals, url);
	const defaults = schoolRaporCriteria(sekolah);
	const criteria = await readClassRaporCriteria(kelasId);
	const semester = kelas.semester?.tipe;
	return json({
		kelasNama: kelas.nama,
		tahunAjaran: kelas.tahunAjaran?.nama ?? '',
		semester:
			semester === 'ganjil'
				? 'Ganjil'
				: semester === 'genap'
					? 'Genap'
					: (kelas.semester?.nama ?? ''),
		canEdit,
		criteria: criteria ?? defaults,
		defaults,
		usesSchoolCriteria: !criteria
	});
};

export const PUT: RequestHandler = async ({ request, locals, url }) => {
	const { kelasId, canEdit } = await classContext(locals, url);
	if (!canEdit) error(403, 'Akun ini tidak dapat mengubah kriteria kelas tersebut.');
	const payload = await request.json().catch(() => null);
	if (!payload || typeof payload !== 'object') error(400, 'Isi kriteria penilaian dengan angka.');
	await ensureClassRaporCriteria();

	if (payload.reset === true) {
		await db.delete(tableKelasRaporKriteria).where(eq(tableKelasRaporKriteria.kelasId, kelasId));
		return json({ message: 'Kriteria kelas kembali ke batas sekolah.' });
	}

	const { cukup, baik } = payload;
	if (
		!Number.isInteger(cukup) ||
		!Number.isInteger(baik) ||
		cukup < 0 ||
		baik > 100 ||
		cukup >= baik
	)
		error(
			400,
			'Isi batas Cukup dan Baik dengan bilangan bulat 0–100. Batas Baik harus lebih tinggi.'
		);

	const [row] = await db
		.select({ minimum: max(tableMataPelajaran.kkm) })
		.from(tableMataPelajaran)
		.where(eq(tableMataPelajaran.kelasId, kelasId));
	const minimum = row?.minimum ?? 0;
	if (cukup < minimum)
		error(400, `Batas Cukup minimal ${minimum}, sesuai KKM tertinggi di kelas ini.`);

	const criteria = { kritCukup: cukup, kritBaik: baik };
	await db
		.insert(tableKelasRaporKriteria)
		.values({ kelasId, ...criteria })
		.onConflictDoUpdate({ target: tableKelasRaporKriteria.kelasId, set: criteria });
	return json({ message: 'Kriteria kelas tersimpan.' });
};
