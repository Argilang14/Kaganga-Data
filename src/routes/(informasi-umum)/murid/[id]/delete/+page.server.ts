import { passivateStudents } from '$lib/server/student-passive';
import { canDorm } from '$lib/dormitory';
import { canManageMurid } from '$lib/murid-permissions';
import type { Actions, PageServerLoad } from './$types';
export const load: PageServerLoad = async ({ locals, url }) => ({
	meta: { title: 'Jadikan murid pasif' },
	fromDorm: url.searchParams.get('student_view') === 'asrama',
	canChangeSchoolStatus: canManageMurid(locals.user),
	canChangeDormPlacement: canDorm(locals.user, 'penempatan')
});
export const actions: Actions = { delete: passivateStudents };
