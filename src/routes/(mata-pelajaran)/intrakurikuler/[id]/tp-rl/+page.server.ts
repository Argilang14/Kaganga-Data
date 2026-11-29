import { ensureMataPelajaranSchema } from '$lib/server/db/ensure-mata-pelajaran';
import { assertAcademicSubjectAccess, canManageClassAcademics } from '$lib/server/academic-assessment-access';
import { getAksesMapelUser } from '$lib/server/mapel-access';
import type { PageServerLoad } from './$types';
import db from '$lib/server/db/index.js';
import { tableMataPelajaran, tableTujuanPembelajaran } from '$lib/server/db/schema.js';
import { agamaMapelNames, agamaMapelOptions, pksMapelNames, pksMapelOptions } from '$lib/statics';
import { unflattenFormData } from '$lib/utils';
import { fail } from '@sveltejs/kit';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { readBufferToAoA } from '$lib/utils/excel.js';

const MAX_IMPORT_FILE_SIZE = 2 * 1024 * 1024; // 2MB

function normalizeCell(value: unknown) {
	if (value == null) return '';
	if (typeof value === 'string') return value.trim();
	if (typeof value === 'number') return value.toString().trim();
	return String(value).trim();
}

function normalizeText(value: string | null | undefined) {
	return value?.trim().toLowerCase() ?? '';
}

function isXlsxMime(type: string | null | undefined) {
	if (!type) return false;
	return type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
}

export const load: PageServerLoad = async ({ depends, parent, locals }) => {
	depends('app:mapel_tp-rl');
	const { mapel } = await parent();
	await ensureMataPelajaranSchema();
	const canManage = Boolean(locals.sekolah &&
		await canManageClassAcademics(locals.user, locals.sekolah.id, mapel.kelasId));
	const access = !canManage && locals.user ? await getAksesMapelUser(locals.user, mapel.kelasId) : null;
	const options = (pksMapelNames as readonly string[]).includes(mapel.nama)
		? pksMapelOptions
		: (agamaMapelNames as readonly string[]).includes(mapel.nama) ? agamaMapelOptions : [];
	const variants = options.length ? await db.query.tableMataPelajaran.findMany({
		columns: { id: true, nama: true },
		where: and(eq(tableMataPelajaran.kelasId, mapel.kelasId),
			inArray(tableMataPelajaran.nama, options.map((option) => option.name)))
	}) : [];
	const agamaOptions = options.flatMap((option) => {
		const variant = variants.find((row) => row.nama === option.name);
		if (option.key === 'umum' || !variant || (access && !access.ids.has(variant.id))) return [];
		return [{ id: variant.id, label: option.label, name: option.name, isActive: variant.id === mapel.id }];
	});
	const tujuanPembelajaran = await db.query.tableTujuanPembelajaran.findMany({
		where: eq(tableTujuanPembelajaran.mataPelajaranId, mapel.id),
		orderBy: asc(tableTujuanPembelajaran.createdAt)
	});
	return {
		tujuanPembelajaran, agamaOptions,
		agamaSelection: agamaOptions.find((option) => option.isActive)?.id.toString() ?? '',
		assignedLocalMapelId: null,
		agamaSelectDisabled: false,
		lockedAgamaSelectionId: null,
		userHasMultiAgama: agamaOptions.length > 1,
		meta: { title: 'Tujuan Pembelajaran - ' + mapel.nama }
	};
};

export const actions = {
	async save({ params, request, locals }) {
		await assertAcademicSubjectAccess(locals, Number(params.id));

		const formData = await request.formData();
		const payload = unflattenFormData<{
			mode?: string;
			lingkupMateri?: string;
			entries?:
				| Array<{ id?: string | number; deskripsi?: string }>
				| { id?: string | number; deskripsi?: string };
		}>(formData);

		const mode = payload.mode === 'edit' ? 'edit' : 'create';
		const mataPelajaranId = Number(params.id);
		if (!Number.isFinite(mataPelajaranId)) {
			return fail(400, { fail: 'Mata pelajaran tidak valid.' });
		}

		const lingkupMateri = (payload.lingkupMateri ?? '').trim();
		if (!lingkupMateri) {
			return fail(400, { fail: 'Lingkup materi wajib diisi.' });
		}

		const rawEntries = Array.isArray(payload.entries)
			? payload.entries
			: payload.entries
				? Object.values(
						payload.entries as Record<string, { id?: string | number; deskripsi?: string }>
					)
				: [];

		const entries = rawEntries
			.map((entry) => {
				const idRaw = typeof entry.id === 'string' ? entry.id.trim() : entry.id;
				const id =
					typeof idRaw === 'number'
						? idRaw
						: typeof idRaw === 'string' && idRaw !== ''
							? Number(idRaw)
							: undefined;
				return {
					id: Number.isFinite(id) ? (id as number) : undefined,
					deskripsi: typeof entry.deskripsi === 'string' ? entry.deskripsi.trim() : ''
				};
			})
			.filter((entry) => entry.deskripsi !== '' || entry.id !== undefined);

		const toInsert = entries.filter((entry) => !entry.id && entry.deskripsi.length > 0);
		const toUpdate = entries.filter((entry) => entry.id && entry.deskripsi.length > 0);
		const toDeleteIds = entries
			.filter((entry) => entry.id && entry.deskripsi.length === 0)
			.map((entry) => entry.id as number);

		const hasDeskripsi = entries.some((entry) => entry.deskripsi.length > 0);

		if (mode === 'create') {
			if (!hasDeskripsi || toInsert.length === 0) {
				return fail(400, { fail: 'Minimal satu tujuan pembelajaran harus diisi.' });
			}

			await db.insert(tableTujuanPembelajaran).values(
				toInsert.map((entry) => ({
					lingkupMateri,
					deskripsi: entry.deskripsi,
					mataPelajaranId
				}))
			);

			return { message: `Tujuan pembelajaran berhasil ditambahkan` };
		}

		if (!hasDeskripsi && toDeleteIds.length === 0) {
			return fail(400, { fail: 'Minimal satu tujuan pembelajaran harus diisi.' });
		}

		if (toUpdate.length === 0 && toInsert.length === 0 && toDeleteIds.length === 0) {
			return { message: `Tidak ada perubahan pada tujuan pembelajaran` };
		}

		return db.transaction(async (tx) => {
			const subjectCondition = eq(tableTujuanPembelajaran.mataPelajaranId, mataPelajaranId);
			const submittedIds = [...new Set(entries.flatMap((entry) => entry.id === undefined ? [] : [entry.id]))];
			if (submittedIds.length) {
				const owned = await tx.select({ id: tableTujuanPembelajaran.id })
					.from(tableTujuanPembelajaran)
					.where(and(subjectCondition, inArray(tableTujuanPembelajaran.id, submittedIds)));
				if (owned.length !== submittedIds.length)
					return fail(400, { fail: 'Tujuan pembelajaran berada di luar mata pelajaran ini.' });
			}
			for (const entry of toUpdate) {
				await tx.update(tableTujuanPembelajaran)
					.set({ lingkupMateri, deskripsi: entry.deskripsi })
					.where(and(subjectCondition, eq(tableTujuanPembelajaran.id, entry.id!)));
			}
			if (toInsert.length) {
				await tx.insert(tableTujuanPembelajaran).values(
					toInsert.map((entry) => ({ lingkupMateri, deskripsi: entry.deskripsi, mataPelajaranId }))
				);
			}
			if (toDeleteIds.length) {
				await tx.delete(tableTujuanPembelajaran)
					.where(and(subjectCondition, inArray(tableTujuanPembelajaran.id, toDeleteIds)));
			}
			return { message: 'Tujuan pembelajaran berhasil diperbarui.' };
		});
	},

	async aigenerate({ params, request, locals }) {
		await assertAcademicSubjectAccess(locals, Number(params.id));
		const mataPelajaranId = Number(params.id);
		const sekolahId = locals.sekolah?.id;
		if (!Number.isInteger(mataPelajaranId) || !sekolahId) {
			return fail(400, { fail: 'Mata pelajaran tidak valid.' });
		}
		const mapel = await db.query.tableMataPelajaran.findFirst({
			columns: { id: true },
			where: eq(tableMataPelajaran.id, mataPelajaranId),
			with: { kelas: { columns: { sekolahId: true } } }
		});
		if (!mapel || mapel.kelas.sekolahId !== sekolahId) {
			return fail(404, { fail: 'Mata pelajaran tidak ditemukan.' });
		}

		const formData = await request.formData();
		const grouped = new Map<number, { lingkupMateri: string; deskripsi: Map<number, string> }>();
		for (const [key, value] of formData.entries()) {
			const match = key.match(/^groups\.(\d+)\.(lingkupMateri|deskripsi\.(\d+))$/);
			if (!match) continue;
			const groupIndex = Number(match[1]);
			if (groupIndex >= 12) continue;
			const group = grouped.get(groupIndex) ?? { lingkupMateri: '', deskripsi: new Map() };
			const text = normalizeCell(value);
			if (match[2] === 'lingkupMateri') group.lingkupMateri = text.slice(0, 150);
			else if (match[3] != null && Number(match[3]) < 12) {
				group.deskripsi.set(Number(match[3]), text.slice(0, 100));
			}
			grouped.set(groupIndex, group);
		}
		const groups = [...grouped.values()]
			.map((group) => ({
				lingkupMateri: group.lingkupMateri.trim(),
				deskripsi: [...group.deskripsi.values()].map((value) => value.trim()).filter(Boolean)
			}))
			.filter((group) => group.lingkupMateri && group.deskripsi.length);
		if (!groups.length) return fail(400, { fail: 'Tidak ada hasil yang dapat disimpan.' });

		const existing = await db.query.tableTujuanPembelajaran.findMany({
			columns: { lingkupMateri: true, deskripsi: true },
			where: eq(tableTujuanPembelajaran.mataPelajaranId, mataPelajaranId)
		});
		const keys = new Set(
			existing.map((entry) => `${normalizeText(entry.lingkupMateri)}::${normalizeText(entry.deskripsi)}`)
		);
		const values: Array<{ lingkupMateri: string; deskripsi: string; mataPelajaranId: number }> = [];
		let duplicateCount = 0;
		for (const group of groups) {
			for (const deskripsi of group.deskripsi) {
				const key = `${normalizeText(group.lingkupMateri)}::${normalizeText(deskripsi)}`;
				if (keys.has(key)) {
					duplicateCount += 1;
					continue;
				}
				keys.add(key);
				values.push({ lingkupMateri: group.lingkupMateri, deskripsi, mataPelajaranId });
			}
		}
		if (values.length) await db.insert(tableTujuanPembelajaran).values(values);
		return {
			message: values.length
				? `${values.length} tujuan pembelajaran berhasil ditambahkan.${duplicateCount ? ` ${duplicateCount} duplikat dilewati.` : ''}`
				: 'Semua hasil sudah tersedia dan tidak disimpan ulang.'
		};
	},

	async delete({ request, locals, params }) {
		await ensureMataPelajaranSchema();
		await assertAcademicSubjectAccess(locals, Number(params.id));

		const formData = await request.formData();
		const idsRaw = formData.getAll('ids');
		const ids = [...new Set(idsRaw.map((value) => Number(value)))];
		if (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
			return fail(400, { fail: 'Data tujuan pembelajaran tidak ditemukan.' });
		}

		const condition = and(
			inArray(tableTujuanPembelajaran.id, ids),
			eq(tableTujuanPembelajaran.mataPelajaranId, Number(params.id))
		);
		return db.transaction(async (tx) => {
			const rows = await tx.select({ id: tableTujuanPembelajaran.id })
				.from(tableTujuanPembelajaran).where(condition);
			if (rows.length !== ids.length)
				return fail(400, { fail: 'Tujuan pembelajaran berada di luar mata pelajaran ini.' });
			await tx.delete(tableTujuanPembelajaran).where(condition);
			return { message: 'Lingkup materi dan tujuan pembelajaran telah dihapus.' };
		});
	},

	async savebobot({
		params,
		request,
		locals
	}: {
		params: Record<string, string>;
		request: Request;
		locals: App.Locals;
	}) {
		await assertAcademicSubjectAccess(locals, Number(params.id));

		const mataPelajaranId = Number(params.id);
		if (!Number.isFinite(mataPelajaranId)) {
			return fail(400, { fail: 'Mata pelajaran tidak valid.' });
		}

		const formData = await request.formData();

		// Extract bobot values from FormData with format bobot[key]=value
		// FormData entries will be like: ["bobot[key]", "value"]
		const bobotMap: Record<string, number> = {};
		for (const [key, value] of formData.entries()) {
			if (key.startsWith('bobot[') && key.endsWith(']')) {
				const bobotKey = key.slice(6, -1); // Extract key from bobot[key]
				const numValue = Number(value);
				if (Number.isFinite(numValue)) {
					bobotMap[bobotKey] = numValue;
				}
			}
		}

		if (Object.keys(bobotMap).length === 0) {
			return fail(400, { fail: 'Tidak ada bobot untuk disimpan.' });
		} // Get all TP for this mapel to update
		const allTP = await db.query.tableTujuanPembelajaran.findMany({
			where: eq(tableTujuanPembelajaran.mataPelajaranId, mataPelajaranId)
		});

		if (allTP.length === 0) {
			return fail(400, { fail: 'Tidak ada tujuan pembelajaran yang ditemukan.' });
		}

		// Group TP by lingkupMateri to find which ones need update
		const groupMap = new Map<string, typeof allTP>();
		for (const tp of allTP) {
			const key = (tp.lingkupMateri ?? '').trim().toLowerCase();
			if (!groupMap.has(key)) {
				groupMap.set(key, []);
			}
			groupMap.get(key)!.push(tp);
		}

		// Update bobot for each lingkupMateri group
		// Key format from client: "lingkupMateri::id1-id2" (from groupKey function)
		let updateCount = 0;
		for (const [key, value] of Object.entries(bobotMap)) {
			// Extract lingkupMateri from group key (everything before ::)
			const lingkupMateri = key.split('::')[0]?.trim() ?? '';
			const tpGroup = groupMap.get(lingkupMateri.toLowerCase());
			if (!tpGroup || tpGroup.length === 0) continue;

			const bobotValue = Number(value);
			if (!Number.isFinite(bobotValue) || bobotValue < 0) continue;

			// Update all TP in this group with the same bobot
			for (const tp of tpGroup) {
				if (tp.bobot !== bobotValue) {
					await db
						.update(tableTujuanPembelajaran)
						.set({ bobot: bobotValue })
						.where(eq(tableTujuanPembelajaran.id, tp.id));
					updateCount++;
				}
			}
		}

		return {
			message: updateCount > 0 ? 'Bobot berhasil disimpan.' : 'Tidak ada perubahan pada bobot.'
		};
	},

	async import({ params, request, locals }) {
		await assertAcademicSubjectAccess(locals, Number(params.id));

		const mataPelajaranId = Number(params.id);
		if (!Number.isFinite(mataPelajaranId)) {
			return fail(400, { fail: 'Mata pelajaran tidak valid.' });
		}

		const formData = await request.formData();
		const file = formData.get('file');
		if (!(file instanceof File) || file.size === 0) {
			return fail(400, { fail: 'File Excel belum dipilih.' });
		}

		if (file.size > MAX_IMPORT_FILE_SIZE) {
			return fail(400, { fail: 'Ukuran file melebihi 2MB.' });
		}

		const filename = (file.name ?? '').toLowerCase();
		if (!filename.endsWith('.xlsx') && !isXlsxMime(file.type)) {
			return fail(400, { fail: 'Format file harus .xlsx.' });
		}

		let rawRows;
		try {
			const buffer = await file.arrayBuffer();
			rawRows = await readBufferToAoA(buffer as ArrayBuffer);
		} catch {
			return fail(400, { fail: 'Gagal membaca file Excel. Pastikan format sesuai.' });
		}

		if (!Array.isArray(rawRows) || rawRows.length === 0) {
			return fail(400, { fail: 'File Excel tidak berisi data.' });
		}

		let headerIndex = -1;
		for (let index = 0; index < rawRows.length; index += 1) {
			const row = rawRows[index];
			const colA = normalizeCell(row?.[0] ?? '');
			const colB = normalizeCell(row?.[1] ?? '');
			if (colA.toLowerCase().includes('lingkup') && colB.toLowerCase().includes('tujuan')) {
				headerIndex = index;
				break;
			}
		}

		if (headerIndex === -1) {
			return fail(400, {
				fail: 'Template tidak valid. Pastikan terdapat kolom "Lingkup Materi" dan "Tujuan Pembelajaran".'
			});
		}

		const dataRows = rawRows.slice(headerIndex + 1);
		let currentLingkup = '';
		const groupOrder: Array<{ lingkupMateri: string; deskripsi: string[] }> = [];
		const groupMap = new Map<string, { lingkupMateri: string; deskripsi: string[] }>();

		for (const row of dataRows) {
			if (!row) continue;
			const lingkupValue = normalizeCell(row[0] ?? '');
			const tujuanValue = normalizeCell(row[1] ?? '');

			if (lingkupValue) {
				currentLingkup = lingkupValue;
			}

			if (!currentLingkup) {
				continue;
			}

			if (!tujuanValue) {
				continue;
			}

			const key = currentLingkup.toLowerCase();
			let group = groupMap.get(key);
			if (!group) {
				group = { lingkupMateri: currentLingkup, deskripsi: [] };
				groupMap.set(key, group);
				groupOrder.push(group);
			}

			if (!group.deskripsi.some((entry) => entry.toLowerCase() === tujuanValue.toLowerCase())) {
				group.deskripsi.push(tujuanValue);
			}
		}

		const cleanedGroups = groupOrder
			.map((group) => ({
				lingkupMateri: group.lingkupMateri,
				deskripsi: group.deskripsi.filter((entry) => entry.length > 0)
			}))
			.filter((group) => group.deskripsi.length > 0);

		if (cleanedGroups.length === 0) {
			return fail(400, { fail: 'Tidak ada tujuan pembelajaran yang ditemukan dalam file.' });
		}

		const existingEntries = await db.query.tableTujuanPembelajaran.findMany({
			columns: { lingkupMateri: true, deskripsi: true },
			where: eq(tableTujuanPembelajaran.mataPelajaranId, mataPelajaranId)
		});

		const existingKeys = new Set(
			existingEntries.map(
				(entry) =>
					`${normalizeCell(entry.lingkupMateri).toLowerCase()}::${normalizeCell(entry.deskripsi).toLowerCase()}`
			)
		);

		const toInsert: Array<{ lingkupMateri: string; deskripsi: string; mataPelajaranId: number }> =
			[];
		let duplicateCount = 0;
		let longEntryCount = 0;

		for (const group of cleanedGroups) {
			const normalizedLingkup = normalizeCell(group.lingkupMateri);
			for (const deskripsi of group.deskripsi) {
				const normalizedDeskripsi = normalizeCell(deskripsi);
				const key = `${normalizedLingkup.toLowerCase()}::${normalizedDeskripsi.toLowerCase()}`;
				if (existingKeys.has(key)) {
					duplicateCount += 1;
					continue;
				}
				existingKeys.add(key);
				if (normalizedDeskripsi.length > 95) {
					longEntryCount += 1;
				}
				toInsert.push({
					lingkupMateri: normalizedLingkup,
					deskripsi: normalizedDeskripsi,
					mataPelajaranId
				});
			}
		}

		if (toInsert.length === 0) {
			return {
				message:
					duplicateCount > 0
						? 'Semua tujuan pembelajaran pada file sudah tersedia.'
						: 'Tidak ada tujuan pembelajaran baru yang ditemukan.'
			};
		}

		await db.insert(tableTujuanPembelajaran).values(toInsert);

		const parts = [`Berhasil mengimpor ${toInsert.length} tujuan pembelajaran.`];
		if (duplicateCount > 0) {
			parts.push(`${duplicateCount} data diabaikan karena sudah ada.`);
		}

		return { message: parts.join(' '), longEntryCount };
	}
};
