import { error } from '@sveltejs/kit';
import { loadReportCompletion } from '$lib/server/report-completion';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent, url }) => {
	const { kelasAktif, academicContext } = await parent();
	const explicit = url.searchParams.get('kelas_id');
	if (explicit !== null && Number(explicit) !== kelasAktif?.id)
		error(403, 'Pilih kelas yang tersedia di pemilih kelas.');
	const period = url.searchParams.get('periode') === 'rts' ? 'rts' : 'ras';
	const meta: PageMeta = { title: 'Kelengkapan Rapor' };
	const semesterId = academicContext?.activeSemesterId;
	const year = academicContext?.tahunAjaranList.find(
		(item) => item.id === academicContext.activeTahunAjaranId
	);
	const semester = year?.semester.find((item) => item.id === semesterId);
	return {
		meta,
		period,
		semester: semester?.nama ?? null,
		year: year?.nama ?? null,
		completion:
			kelasAktif && semesterId
				? await loadReportCompletion(locals, kelasAktif.id, semesterId, period)
				: null
	};
};
