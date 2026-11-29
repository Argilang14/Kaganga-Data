import { json, type RequestHandler } from '@sveltejs/kit';
import { getAksesMapelUser } from '$lib/server/mapel-access';

export const GET: RequestHandler = async ({ url, locals }) => {
	const kelasId = Number(url.searchParams.get('kelas_id'));
	if (!Number.isSafeInteger(kelasId) || kelasId < 1)
		return json({ error: 'Pilih kelas yang valid.' }, { status: 400 });
	const access = locals.user && await getAksesMapelUser(locals.user, kelasId);
	return json({ assignedLocalMapelId: access && access.ids.size === 1 ? [...access.ids][0] : null });
};
