import { error } from '@sveltejs/kit';
import { canPrintDocument } from '$lib/role-menu-access';
import { resolveSchoolPdfVariant } from '$lib/server/pdf/school-variant';
import { documentPdfFilename, pdfDisposition } from '$lib/pdf-filename';
import db from '$lib/server/db';
import { tableMurid } from '$lib/server/db/schema';
import { and, eq } from 'drizzle-orm';
import { consumePdfParams } from '$lib/server/pdf/token-store';
import { generatePDF } from '$lib/server/pdf/generate';
import { getCoverPreviewPayload } from '../../../cover/preview-data';
import { getRaporPreviewPayload } from '../../../rapor/preview-data';
import { getBiodataPreviewPayload } from '../../../biodata/preview-data';
import { getKeasramaanPreviewPayload } from '../../../keasramaan/preview-data';
import { getPiagamPreviewPayload } from '../../../piagam/preview-data';
import { getKartuAbsensiPreviewPayload } from '../../../kartu-absensi/preview-data';
import { getJadwalPelajaranPreviewPayload } from '../../../jadwal-pelajaran/preview-data';
import { getKalenderPendidikanPreviewPayload } from '../../../kalender-pendidikan/preview-data';
import type { RequestHandler } from './$types';
import type { DocumentType } from '$lib/server/pdf/generate';

export const GET = (async ({ locals, params }) => {
	const stored = consumePdfParams(params.token);
	if (!stored) {
		throw error(410, 'Token tidak valid atau sudah kedaluwarsa.');
	}
	if (!canPrintDocument(locals.user, stored.docType))
		throw error(403, 'Jenis dokumen tidak diizinkan untuk akun ini.');

	const url = new URL('http://localhost');
	if (stored.muridId) url.searchParams.set('murid_id', String(stored.muridId));
	if (stored.kelasId) url.searchParams.set('kelas_id', String(stored.kelasId));
	if (stored.penempatanId) url.searchParams.set('penempatan_id', String(stored.penempatanId));
	if (stored.tpMode === 'full-desc') url.searchParams.set('full_tp', 'desc');
	if (stored.kritCukup != null) url.searchParams.set('krit_cukup', String(stored.kritCukup));
	if (stored.kritBaik != null) url.searchParams.set('krit_baik', String(stored.kritBaik));
	if (stored.template) url.searchParams.set('template', stored.template);
	if (typeof stored.bgLogo === 'boolean') url.searchParams.set('bg_logo', stored.bgLogo ? '1' : '0');
	if (stored.raporPeriode) url.searchParams.set('rapor_periode', stored.raporPeriode);
	if (stored.parentSignature) url.searchParams.set('ttd_wali', stored.parentSignature);
	if (stored.orientation) url.searchParams.set('orientation', stored.orientation);
	if (stored.layoutMode) url.searchParams.set('layout_mode', stored.layoutMode);
	if (stored.includeSchoolMarks) url.searchParams.set('school_marks', '1');
	if (stored.jenjang) url.searchParams.set('jenjang', stored.jenjang);
	if (stored.periodeMode) url.searchParams.set('periode_mode', stored.periodeMode);
	if (stored.tahunAjaranId) url.searchParams.set('tahun_ajaran_id', String(stored.tahunAjaranId));
	if (stored.jenisJadwal) url.searchParams.set('jenis', stored.jenisJadwal);
	if (stored.semesterId) url.searchParams.set('semester_id', String(stored.semesterId));
	if (stored.wakaKurikulumPegawaiId) {
		url.searchParams.set('waka_kurikulum_pegawai_id', String(stored.wakaKurikulumPegawaiId));
	}
	if (stored.kartuLayout) url.searchParams.set('kartu_layout', stored.kartuLayout);

	const docType = stored.docType as DocumentType;

	let data: unknown;
	switch (docType) {
		case 'cover': {
			const p = await getCoverPreviewPayload({ locals, url });
			data = p.coverData;
			break;
		}
		case 'rapor': {
			const p = await getRaporPreviewPayload({ locals, url });
			data = p.raporData;
			break;
		}
		case 'biodata': {
			const p = await getBiodataPreviewPayload({ locals, url });
			data = p.biodataData;
			break;
		}
		case 'keasramaan': {
			const p = await getKeasramaanPreviewPayload({ locals, url });
			if (!p) throw error(400, 'Data rapor keasramaan tidak ditemukan.');
			data = p.keasramaanData;
			break;
		}
		case 'piagam': {
			const p = await getPiagamPreviewPayload({ locals, url });
			data = p.piagamData;
			break;
		}
		case 'kartu-absensi': {
			const p = await getKartuAbsensiPreviewPayload({ locals, url });
			data = p.kartuAbsensiData;
			break;
		}
		case 'jadwal-pelajaran': {
			const p = await getJadwalPelajaranPreviewPayload({ locals, url });
			data = p.jadwalPelajaranData;
			break;
		}
		case 'kalender-pendidikan': {
			const p = await getKalenderPendidikanPreviewPayload({ locals, url });
			data = p.kalenderPendidikanData;
			break;
		}
		default:
			throw error(400, `Unknown document type: ${docType}`);
	}

	let pdfBuffer;
	try {
		pdfBuffer = await generatePDF(
			docType,
			data as unknown as Record<string, unknown>,
			stored.template,
			resolveSchoolPdfVariant(docType, locals)
		);
	} catch (e) {
		console.error('PDF generation failed:', e);
		throw error(500, 'Gagal menghasilkan PDF: ' + (e instanceof Error ? e.message : String(e)));
	}

	const student =
		stored.muridId && locals.sekolah
			? await db.query.tableMurid.findFirst({
					columns: { nama: true },
					where: and(
						eq(tableMurid.id, stored.muridId),
						eq(tableMurid.sekolahId, locals.sekolah.id)
					),
					with: {
						kelas: { columns: { nama: true }, with: { tahunAjaran: { columns: { nama: true } } } }
					}
				})
			: undefined;
	const filename = documentPdfFilename(
		docType,
		data as Record<string, unknown>,
		student
			? { nama: student.nama, kelas: student.kelas?.nama, tahun: student.kelas?.tahunAjaran?.nama }
			: undefined
	);
	return new Response(new Blob([pdfBuffer as unknown as BlobPart], { type: 'application/pdf' }), {
		headers: {
			'Content-Disposition': pdfDisposition(filename)
		}
	});
}) satisfies RequestHandler;
