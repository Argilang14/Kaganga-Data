import { canAttendance } from '$lib/attendance-access';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { resolveSekolahAcademicContext } from '$lib/server/db/academic';
import {
	exportStudentExchange,
	requireStudentExchangeAccess,
	studentExchangeWorkbook,
	studentExchangeCsv,
	StudentExchangeError
} from '$lib/server/student-exchange';

export const GET: RequestHandler = async ({ locals, url }) => {
	try {
		const passive = url.searchParams.get('scope') === 'pasif';
		const schoolId = requireStudentExchangeAccess(locals, passive);
		const academic =
			passive || !url.searchParams.has('semesterId')
				? await resolveSekolahAcademicContext(schoolId)
				: null;
		const semesterId =
			!passive && url.searchParams.has('semesterId')
				? Number(url.searchParams.get('semesterId'))
				: (academic?.activeSemesterId ??
					(passive
						? academic?.tahunAjaranList.find((year) => year.semester.length)?.semester[0]?.id
						: null));
		if (!semesterId || !Number.isInteger(semesterId))
			throw new StudentExchangeError('Pilih semester terlebih dahulu.');
		const data = await exportStudentExchange(
			{
				schoolId,
				semesterId,
				qrManage: canAttendance(locals.user, 'qr_manage')
			},
			passive
		);
		const csv = url.searchParams.get('format') === 'csv';
		const body = csv
			? studentExchangeCsv(data.records)
			: await studentExchangeWorkbook(
					data.records,
					`${data.school} | ${passive ? 'Murid Pasif' : data.semester} | ${data.records.length} siswa`
				);
		return new Response(body, {
			headers: {
				'Content-Type': csv
					? 'text/csv; charset=utf-8'
					: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
				'Content-Disposition': `attachment; filename="${passive ? 'data-murid-pasif' : 'data-siswa-setara-kaganga'}.${csv ? 'csv' : 'xlsx'}"`,
				'Cache-Control': 'private, no-store'
			}
		});
	} catch (cause) {
		if (cause instanceof StudentExchangeError) error(cause.status, cause.message);
		throw cause;
	}
};
