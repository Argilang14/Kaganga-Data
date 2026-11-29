import { canManageClassAcademics } from '$lib/server/academic-assessment-access';
import { getAksesMapelUser } from '$lib/server/mapel-access';
import { canAccessExportClass } from '$lib/server/class-export-access';
import { error } from '@sveltejs/kit';
import db from '$lib/server/db';
import {
	tableAsesmenFormatif,
	tableMataPelajaran,
	tableMurid,
	tableTujuanPembelajaran,
} from '$lib/server/db/schema';
import { ensureAsesmenFormatifSchema } from '$lib/server/db/ensure-asesmen-formatif';
import { asc, and, eq, inArray } from 'drizzle-orm';
import { redirect } from '@sveltejs/kit';

const CATEGORY_LABEL: Record<ProgressCategory, string> = {
	'sangat-baik': 'Sangat baik',
	baik: 'Baik',
	'perlu-pendalaman': 'Perlu pendalaman',
	'perlu-bimbingan': 'Perlu bimbingan'
};

const DEFAULT_LINGKUP = 'Tanpa lingkup materi';

const AGAMA_BASE_SUBJECT = 'Pendidikan Agama dan Budi Pekerti';
const AGAMA_MAPEL_VALUE = 'agama';

const AGAMA_VARIANT_MAP: Record<string, string> = {
	islam: 'Pendidikan Agama Islam dan Budi Pekerti',
	kristen: 'Pendidikan Agama Kristen dan Budi Pekerti',
	protestan: 'Pendidikan Agama Kristen dan Budi Pekerti',
	katolik: 'Pendidikan Agama Katolik dan Budi Pekerti',
	katholik: 'Pendidikan Agama Katolik dan Budi Pekerti',
	hindu: 'Pendidikan Agama Hindu dan Budi Pekerti',
	budha: 'Pendidikan Agama Buddha dan Budi Pekerti',
	buddha: 'Pendidikan Agama Buddha dan Budi Pekerti',
	buddhist: 'Pendidikan Agama Buddha dan Budi Pekerti',
	khonghucu: 'Pendidikan Agama Khonghucu dan Budi Pekerti',
	'khong hu cu': 'Pendidikan Agama Khonghucu dan Budi Pekerti',
	konghucu: 'Pendidikan Agama Khonghucu dan Budi Pekerti'
};

const PKS_BASE_SUBJECT = 'Pendalaman Kitab Suci';
const PKS_MAPEL_VALUE = 'pks';

const PKS_VARIANT_MAP: Record<string, string> = {
	islam: 'Pendalaman Kitab Suci Islam',
	kristen: 'Pendalaman Kitab Suci Kristen',
	protestan: 'Pendalaman Kitab Suci Kristen',
	katolik: 'Pendalaman Kitab Suci Katolik',
	katholik: 'Pendalaman Kitab Suci Katolik',
	hindu: 'Pendalaman Kitab Suci Hindu',
	budha: 'Pendalaman Kitab Suci Buddha',
	buddha: 'Pendalaman Kitab Suci Buddha',
	buddhist: 'Pendalaman Kitab Suci Buddha',
	khonghucu: 'Pendalaman Kitab Suci Khonghucu',
	'khong hu cu': 'Pendalaman Kitab Suci Khonghucu',
	konghucu: 'Pendalaman Kitab Suci Khonghucu'
};

function normalizeText(value: string | null | undefined) {
	return value?.trim().toLowerCase() ?? '';
}

function isAgamaSubject(name: string) {
	return normalizeText(name).startsWith('pendidikan agama');
}

function isPksSubject(name: string) {
	return normalizeText(name).startsWith('pendalaman kitab suci');
}

function resolveAgamaVariantName(agama: string | null | undefined) {
	const normalized = normalizeText(agama);
	return AGAMA_VARIANT_MAP[normalized] ?? null;
}

function resolvePksVariantName(agama: string | null | undefined) {
	const normalized = normalizeText(agama);
	return PKS_VARIANT_MAP[normalized] ?? null;
}

type ProgressCategory = 'sangat-baik' | 'baik' | 'perlu-pendalaman' | 'perlu-bimbingan';

type ProgressSummaryPart = {
	kategori: ProgressCategory;
	kategoriLabel: string;
	lingkupMateri: string;
	tuntas: number;
	totalTujuan: number;
};

function resolveCategory(tuntas: number, total: number): ProgressCategory {
	if (total <= 0) return 'perlu-bimbingan';
	const ratio = tuntas / total;
	if (ratio >= 1) return 'sangat-baik';
	if (ratio >= 2 / 3) return 'baik';
	if (ratio >= 0.5) return 'perlu-pendalaman';
	return 'perlu-bimbingan';
}

function buildSummarySentence(parts: ProgressSummaryPart[]): string | null {
	if (!parts.length) return null;
	const formatted = parts.map((part, index) => {
		const kategoriLabel = index === 0 ? part.kategoriLabel : part.kategoriLabel.toLowerCase();
		const lingkup = part.lingkupMateri.toLowerCase();
		return `${kategoriLabel} dalam materi ${lingkup} (${part.tuntas}/${part.totalTujuan} TP)`;
	});
	let sentence: string;
	if (formatted.length === 1) {
		sentence = formatted[0];
	} else if (formatted.length === 2) {
		sentence = `${formatted[0]} dan ${formatted[1]}`;
	} else {
		sentence = `${formatted.slice(0, -1).join(', ')}, dan ${formatted.at(-1)}`;
	}
	if (!sentence) return null;
	const capitalized = sentence.charAt(0).toUpperCase() + sentence.slice(1);
	return capitalized.endsWith('.') ? capitalized : `${capitalized}.`;
}
export async function load({ parent, url, depends, locals }) {
	depends('app:asesmen-formatif');
	const { kelasAktif, user } = await parent();
	const meta: PageMeta = { title: 'Asesmen Formatif' };
	const perPage = 20;
	const requestedPage = Number(url.searchParams.get('page')) || 1;
	const pageNumber =
		Number.isFinite(requestedPage) && requestedPage > 0 ? Math.floor(requestedPage) : 1;

	if (!kelasAktif?.id) {
		return {
			meta,
			mapelList: [],
			selectedMapelValue: null,
			selectedMapel: null,
			tujuanGroups: [] as Array<{ lingkupMateri: string; totalTujuan: number }>,
			jumlahTujuan: 0,
			daftarMurid: [],
			search: null,
			page: {
				currentPage: 1,
				totalPages: 1,
				totalItems: 0,
				perPage,
				search: null
			}
		};
	}

	let mapelRecords = await db.query.tableMataPelajaran.findMany({
		columns: { id: true, nama: true },
		where: eq(tableMataPelajaran.kelasId, kelasAktif.id),
		orderBy: asc(tableMataPelajaran.nama)
	});

	if (
		!user ||
		!locals.sekolah ||
		!(await canAccessExportClass(user, locals.sekolah.id, kelasAktif.id, {
			includeGuardians: false, includeLegacyTeaching: true
		}))
	)
		error(403, 'Kelas di luar penugasan.');
	const canManage = await canManageClassAcademics(user, locals.sekolah.id, kelasAktif.id);
	const access = canManage ? null : await getAksesMapelUser(user, kelasAktif.id);
	if (access) mapelRecords = mapelRecords.filter((mapel) => access.ids.has(mapel.id));

	const allowedAgamaForUser = access
		? Object.entries(AGAMA_VARIANT_MAP).find(([, name]) =>
				mapelRecords.some((record) => normalizeText(record.nama) === normalizeText(name))
			)?.[0] ?? null
		: null;
	let agamaBaseMapel: (typeof mapelRecords)[number] | null = null;
	const agamaVariantRecords: typeof mapelRecords = [];
	let pksBaseMapel: (typeof mapelRecords)[number] | null = null;
	const pksVariantRecords: typeof mapelRecords = [];
	const regularOptions: Array<{ value: string; nama: string }> = [];

	for (const record of mapelRecords) {
		if (isAgamaSubject(record.nama)) {
			if (normalizeText(record.nama) === normalizeText(AGAMA_BASE_SUBJECT)) {
				agamaBaseMapel = record;
			} else {
				agamaVariantRecords.push(record);
			}
		} else if (isPksSubject(record.nama)) {
			if (normalizeText(record.nama) === normalizeText(PKS_BASE_SUBJECT)) {
				pksBaseMapel = record;
			} else {
				pksVariantRecords.push(record);
			}
		} else {
			regularOptions.push({ value: String(record.id), nama: record.nama });
		}
	}

	regularOptions.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

	const mapelOptions = [...regularOptions];
	// Only show "Pendidikan Agama dan Budi Pekerti" if we have the base mapel OR variant records
	// that actually exist in the kelas (not deleted)
	if (agamaBaseMapel || agamaVariantRecords.length > 0) {
		const exists = mapelOptions.some(
			(option) => normalizeText(option.nama) === normalizeText(AGAMA_BASE_SUBJECT)
		);
		if (!exists) {
			mapelOptions.unshift({ value: AGAMA_MAPEL_VALUE, nama: AGAMA_BASE_SUBJECT });
		}
	}
	// Only show "Pendalaman Kitab Suci" if we have the base mapel OR variant records
	// that actually exist in the kelas (not deleted)
	if (pksBaseMapel || pksVariantRecords.length > 0) {
		const exists = mapelOptions.some(
			(option) => normalizeText(option.nama) === normalizeText(PKS_BASE_SUBJECT)
		);
		if (!exists) {
			mapelOptions.unshift({ value: PKS_MAPEL_VALUE, nama: PKS_BASE_SUBJECT });
		}
	}

	// Build mapelByName to include agama and PKS variants even if they're not in mapelRecords
	// This ensures pickMapelIdForMurid can find the correct mapel ID for students with agama/PKS assignment
	const mapelByName = new Map(mapelRecords.map((record) => [normalizeText(record.nama), record]));

	// Add agama variants to mapelByName if not already present
	for (const record of agamaVariantRecords) {
		const key = normalizeText(record.nama);
		if (!mapelByName.has(key)) {
			mapelByName.set(key, record);
		}
	}

	// Add agama base subject to mapelByName if present
	if (agamaBaseMapel) {
		const key = normalizeText(agamaBaseMapel.nama);
		if (!mapelByName.has(key)) {
			mapelByName.set(key, agamaBaseMapel);
		}
	}

	// Add PKS variants to mapelByName if not already present
	for (const record of pksVariantRecords) {
		const key = normalizeText(record.nama);
		if (!mapelByName.has(key)) {
			mapelByName.set(key, record);
		}
	}

	// Add PKS base subject to mapelByName if present
	if (pksBaseMapel) {
		const key = normalizeText(pksBaseMapel.nama);
		if (!mapelByName.has(key)) {
			mapelByName.set(key, pksBaseMapel);
		}
	}

	const requestedValue = url.searchParams.get('mapel_id');
	const requestedMapel = mapelRecords.find((row) => String(row.id) === requestedValue);
	const requestedOption = requestedMapel && isAgamaSubject(requestedMapel.nama)
		? AGAMA_MAPEL_VALUE
		: requestedMapel && isPksSubject(requestedMapel.nama) ? PKS_MAPEL_VALUE : requestedValue;
	const selectedMapelValue = mapelOptions.find((option) => option.value === requestedOption)?.value
		?? mapelOptions[0]?.value ?? null;

	const isAgamaSelected = selectedMapelValue === AGAMA_MAPEL_VALUE;
	const isPksSelected = selectedMapelValue === PKS_MAPEL_VALUE;
	const selectedMapelRecord =
		!isAgamaSelected && !isPksSelected && selectedMapelValue
			? (mapelRecords.find((record) => String(record.id) === selectedMapelValue) ?? null)
			: null;
	const selectedMapel = isAgamaSelected
		? agamaBaseMapel
			? { id: agamaBaseMapel.id, nama: agamaBaseMapel.nama }
			: { id: null, nama: AGAMA_BASE_SUBJECT }
		: isPksSelected
			? pksBaseMapel
				? { id: pksBaseMapel.id, nama: pksBaseMapel.nama }
				: { id: null, nama: PKS_BASE_SUBJECT }
			: selectedMapelRecord;

	const muridRecords = await db.query.tableMurid.findMany({
		columns: { id: true, nama: true, agama: true },
		where: and(eq(tableMurid.kelasId, kelasAktif.id), activeMuridFilter()),
		orderBy: asc(tableMurid.nama)
	});

	const rawSearch = url.searchParams.get('q')?.trim() ?? '';
	const searchTerm = rawSearch ? rawSearch : null;
	const searchLower = searchTerm ? searchTerm.toLowerCase() : null;
	const filteredMuridRecords = searchLower
		? muridRecords.filter((murid) => murid.nama.toLowerCase().includes(searchLower))
		: muridRecords;

	const totalItems = filteredMuridRecords.length;
	const totalPages = Math.max(1, Math.ceil(totalItems / perPage));
	const currentPage = Math.min(Math.max(pageNumber, 1), totalPages);
	const offset = (currentPage - 1) * perPage;
	const paginatedMuridRecords = filteredMuridRecords.slice(offset, offset + perPage);

	if (pageNumber !== currentPage) {
		const params = new URLSearchParams(url.searchParams);
		if (currentPage <= 1) {
			params.delete('page');
		} else {
			params.set('page', String(currentPage));
		}
		throw redirect(303, `${url.pathname}${params.size ? `?${params}` : ''}`);
	}

	if (!selectedMapelValue) {
		return {
			meta,
			mapelList: mapelOptions,
			selectedMapelValue: null,
			selectedMapel: null,
			tujuanGroups: [] as Array<{ lingkupMateri: string; totalTujuan: number }>,
			jumlahTujuan: 0,
			daftarMurid: paginatedMuridRecords.map((murid, index) => ({
				id: murid.id,
				nama: murid.nama,
				no: offset + index + 1,
				progressText: null,
				progressSummaryParts: [] as ProgressSummaryPart[],
				hasPenilaian: false,
				nilaiHref: null,
				canNilai: true
			})),
			search: searchTerm,
			page: {
				currentPage,
				totalPages,
				totalItems,
				perPage,
				search: searchTerm
			}
		};
	}

	await ensureAsesmenFormatifSchema();

	const agamaMapelIds = [
		...agamaVariantRecords.map((record) => record.id),
		...(agamaBaseMapel ? [agamaBaseMapel.id] : [])
	];
	const pksMapelIds = [
		...pksVariantRecords.map((record) => record.id),
		...(pksBaseMapel ? [pksBaseMapel.id] : [])
	];
	const relevantMapelIds = isAgamaSelected
		? Array.from(new Set(agamaMapelIds))
		: isPksSelected
			? Array.from(new Set(pksMapelIds))
			: selectedMapelRecord
				? [selectedMapelRecord.id]
				: [];

	const tujuanRecords = relevantMapelIds.length
		? await db.query.tableTujuanPembelajaran.findMany({
				columns: { id: true, lingkupMateri: true, mataPelajaranId: true },
				where: inArray(tableTujuanPembelajaran.mataPelajaranId, relevantMapelIds),
				orderBy: [
					asc(tableTujuanPembelajaran.mataPelajaranId),
					asc(tableTujuanPembelajaran.lingkupMateri),
					asc(tableTujuanPembelajaran.id)
				]
			})
		: [];

	const tujuanByMapel = new Map<number, typeof tujuanRecords>();
	const groupedTujuanByMapel = new Map<number, Map<string, typeof tujuanRecords>>();
	for (const tujuan of tujuanRecords) {
		const list = tujuanByMapel.get(tujuan.mataPelajaranId);
		if (list) {
			list.push(tujuan);
		} else {
			tujuanByMapel.set(tujuan.mataPelajaranId, [tujuan]);
		}
		const lingkup = tujuan.lingkupMateri?.trim() || DEFAULT_LINGKUP;
		let map = groupedTujuanByMapel.get(tujuan.mataPelajaranId);
		if (!map) {
			map = new Map();
			groupedTujuanByMapel.set(tujuan.mataPelajaranId, map);
		}
		const groupList = map.get(lingkup);
		if (groupList) {
			groupList.push(tujuan);
		} else {
			map.set(lingkup, [tujuan]);
		}
	}

	const tujuanIds = tujuanRecords.map((record) => record.id);
	const muridIds = filteredMuridRecords.map((murid) => murid.id);

	const asesmenRecords =
		relevantMapelIds.length && tujuanIds.length && muridIds.length
			? await db.query.tableAsesmenFormatif.findMany({
					columns: {
						muridId: true,
						mataPelajaranId: true,
						tujuanPembelajaranId: true,
						tuntas: true
					},
					where: and(
						inArray(tableAsesmenFormatif.mataPelajaranId, relevantMapelIds),
						inArray(tableAsesmenFormatif.muridId, muridIds),
						inArray(tableAsesmenFormatif.tujuanPembelajaranId, tujuanIds)
					)
				})
			: [];

	const asesmenByMurid = new Map<number, Map<number, boolean>>();
	for (const record of asesmenRecords) {
		let muridMap = asesmenByMurid.get(record.muridId);
		if (!muridMap) {
			muridMap = new Map();
			asesmenByMurid.set(record.muridId, muridMap);
		}
		muridMap.set(record.tujuanPembelajaranId, Boolean(record.tuntas));
	}

	const pickMapelIdForMurid = (muridAgama: string | null | undefined): number | null => {
		if (isAgamaSelected) {
			const variantName = resolveAgamaVariantName(muridAgama);
			if (variantName) {
				const variantRecord = mapelByName.get(normalizeText(variantName));
				if (variantRecord) {
					return variantRecord.id;
				}
			}
			if (agamaBaseMapel) {
				return agamaBaseMapel.id;
			}
			return agamaVariantRecords[0]?.id ?? null;
		}
		if (isPksSelected) {
			const variantName = resolvePksVariantName(muridAgama);
			if (variantName) {
				const variantRecord = mapelByName.get(normalizeText(variantName));
				if (variantRecord) {
					return variantRecord.id;
				}
			}
			if (pksBaseMapel) {
				return pksBaseMapel.id;
			}
			return pksVariantRecords[0]?.id ?? null;
		}
		return selectedMapelRecord?.id ?? null;
	};

	const daftarMurid = paginatedMuridRecords.map((murid, index) => {
		const targetMapelId = pickMapelIdForMurid(murid.agama);
		const asesmen = asesmenByMurid.get(murid.id) ?? new Map();
		const tujuanList = targetMapelId ? (tujuanByMapel.get(targetMapelId) ?? []) : [];
		const groupedTujuan = targetMapelId
			? (groupedTujuanByMapel.get(targetMapelId) ?? new Map<string, typeof tujuanRecords>())
			: new Map<string, typeof tujuanRecords>();
		const parts: ProgressSummaryPart[] = [];

		for (const [lingkupMateri, tujuan] of groupedTujuan.entries()) {
			const totalTujuan = tujuan.length;
			const tuntas = tujuan.reduce((count, item) => count + (asesmen.get(item.id) ? 1 : 0), 0);
			const kategori = resolveCategory(tuntas, totalTujuan);
			parts.push({
				kategori,
				kategoriLabel: CATEGORY_LABEL[kategori],
				lingkupMateri,
				tuntas,
				totalTujuan
			});
		}

		const hasPenilaian = tujuanList.some((tujuan) => asesmen.has(tujuan.id));
		let progressText: string | null = null;
		let progressSummaryParts = parts.filter((part) => part.totalTujuan > 0);

		if (!targetMapelId) {
			progressText = `Mata pelajaran agama untuk agama ${murid.agama ?? 'tidak diketahui'} belum tersedia.`;
			progressSummaryParts = [];
		} else if (!tujuanList.length) {
			progressText = 'Belum ada tujuan pembelajaran pada mata pelajaran ini.';
			progressSummaryParts = [];
		} else if (!hasPenilaian) {
			progressText = 'Belum ada nilai.';
			progressSummaryParts = [];
		} else if (!progressSummaryParts.length) {
			progressText = 'Belum ada nilai.';
		}

		if (!progressText && progressSummaryParts.length) {
			progressText = buildSummarySentence(progressSummaryParts) ?? 'Belum ada nilai.';
		}

		const canAccess = (() => {
			return !access || (targetMapelId != null && access.ids.has(targetMapelId));
		})();

		return {
			id: murid.id,
			nama: murid.nama,
			no: offset + index + 1,
			progressText,
			progressSummaryParts,
			hasPenilaian,
			nilaiHref:
				targetMapelId && canAccess
					? `/asesmen-formatif/formulir-asesmen?murid_id=${murid.id}&mapel_id=${targetMapelId}`
					: null,
			canNilai: Boolean(canAccess)
		};
	});

	const tujuanGroups =
		!isAgamaSelected && !isPksSelected && selectedMapelRecord
			? Array.from(
					(groupedTujuanByMapel.get(selectedMapelRecord.id) ?? new Map()).entries(),
					([lingkupMateri, tujuan]) => ({
						lingkupMateri,
						totalTujuan: tujuan.length
					})
				)
			: [];

	const jumlahTujuan =
		!isAgamaSelected && !isPksSelected && selectedMapelRecord
			? (tujuanByMapel.get(selectedMapelRecord.id)?.length ?? 0)
			: 0;

	return {
		meta,
		mapelList: mapelOptions,
		selectedMapelValue,
		selectedMapel,
		tujuanGroups,
		jumlahTujuan,
		daftarMurid,
		allowedAgamaForUser,
		search: searchTerm,
		page: {
			currentPage,
			totalPages,
			totalItems,
			perPage,
			search: searchTerm
		}
	};
}
import { activeMuridFilter } from '$lib/server/murid-query';
