import { loadStudentRegistry } from '$lib/server/student-registry';
import { loadStudentArchive, studentArchiveActions } from '$lib/server/student-archive';
import type { PageServerLoad } from './$types';

export const load = (async (event) => {
	if (event.url.searchParams.get('view') === 'arsip') {
		const archive = await loadStudentArchive(event);
		return { meta: archive.meta, archive, registry: null };
	}
	return { ...(await loadStudentRegistry(event, 'semua')), archive: null };
}) satisfies PageServerLoad;

export const actions = studentArchiveActions;
