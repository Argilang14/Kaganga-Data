import { assertAcademicSubjectAccess } from '$lib/server/academic-assessment-access';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ params, locals }) => {
	const mapel = await assertAcademicSubjectAccess(locals, Number(params.id));
	return { mapel, meta: { title: 'Mata Pelajaran - ' + mapel.nama } };
};
