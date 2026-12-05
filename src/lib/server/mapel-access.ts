import { schoolWideAcademic, type RoleUser } from '$lib/user-role';
import db from '$lib/server/db';
import {
	tableAuthUserMataPelajaran,
	tableAuthUserKelas,
	tableAuthUser,
	tableMataPelajaran
} from '$lib/server/db/schema';
import { agamaMapelNames, agamaParentName, pksMapelNames, pksParentName } from '$lib/statics';
import { and, eq, inArray, or, type SQL } from 'drizzle-orm';

// Akses penilaian per kelas menggunakan ID mapel yang ditugaskan secara langsung.

/** Cek apakah user perlu difilter hanya ke mapel yang di-assign.
 *  - tipe 'user' → selalu filter.
 *  - tipe 'wali_kelas' → filter di kelas BUKAN miliknya, bebas di kelasnya sendiri. */
export function needsMapelFilter(
	user:
		| {
				type?: string;
				id?: number;
				jabatanAkses?: string | null;
				kelasId?: number | null;
				roles?: readonly string[] | null;
				waliKelasIds?: readonly number[];
				ownKelasIds?: number[] | null;
		  }
		| null
		| undefined,
	selectedKelasId: number | null | undefined
): boolean {
	if (!user?.id) return false;
	if (schoolWideAcademic(user)) return false;
	if (selectedKelasId && user.waliKelasIds?.includes(selectedKelasId)) return false;
	if (user.type === 'user') return true;
	if (user.type === 'wali_kelas' && selectedKelasId != null) {
		const ownIds = user.ownKelasIds?.length ? user.ownKelasIds : [user.kelasId];
		if (!ownIds.includes(selectedKelasId)) return true;
	}
	return false;
}

type MapelInti = { id: number; kelasId: number; nama: string | null };

function norm(value: string | null | undefined) {
	return (value ?? '').trim().toLowerCase();
}

const agamaNames = new Set(agamaMapelNames.map(norm));

function agamaKey(name: string | null): string | null {
	const key = norm(name);
	if (key === 'pabp' || key === 'papb') return norm(agamaParentName);
	return agamaNames.has(key) ? key : null;
}

const FAMILIES: Array<{ members: string[]; parent: string }> = [
	{ members: agamaMapelNames.map(norm), parent: norm(agamaParentName) },
	{ members: pksMapelNames.map(norm), parent: norm(pksParentName) }
];

function familyParentName(nama: string | null | undefined): string | null {
	const n = norm(nama);
	for (const family of FAMILIES) {
		if (family.members.includes(n) && n !== family.parent) {
			return family.parent;
		}
	}
	return null;
}

export type AksesMapel = {
	ids: Set<number>;
	/** Nama normalized (trim+lowercase) untuk perbandingan di sisi aplikasi. */
	names: Set<string>;
	/** Nama asli (hanya trim) untuk dipakai di query SQL (inArray dsb). */
	rawNames: Set<string>;
};

export async function getAksesMapelUser(
	user: {
		id: number;
		mataPelajaranId?: number | null;
	},
	targetKelasId?: number | null
): Promise<AksesMapel> {
	const assigned = await db.query.tableAuthUserMataPelajaran.findMany({
		columns: { mataPelajaranId: true },
		where: eq(tableAuthUserMataPelajaran.authUserId, user.id)
	});
	const ids = new Set(assigned.map((row) => row.mataPelajaranId));
	if (!ids.size && user.mataPelajaranId) ids.add(user.mataPelajaranId);

	if (!ids.size) return { ids, names: new Set(), rawNames: new Set() };

	let intiRows = await db.query.tableMataPelajaran.findMany({
		columns: { id: true, kelasId: true, nama: true, dapodikPembelajaranId: true },
		with: { kelas: { columns: { sekolahId: true, tahunAjaranId: true, semesterId: true } } },
		where: inArray(tableMataPelajaran.id, Array.from(ids))
	});

	if (targetKelasId) {
		const target = await db.query.tableKelas.findFirst({
			where: (k, { eq }) => eq(k.id, targetKelasId),
			columns: { id: true, sekolahId: true, tahunAjaranId: true, semesterId: true },
			with: {
				semester: { columns: { isAktif: true } },
				tahunAjaran: { columns: { isAktif: true } }
			}
		});
		const account = await db.query.tableAuthUser.findFirst({
			where: eq(tableAuthUser.id, user.id),
			columns: { sekolahId: true, kelasId: true }
		});
		const links = await db.query.tableAuthUserKelas.findMany({
			where: eq(tableAuthUserKelas.authUserId, user.id),
			columns: { kelasId: true }
		});
		const classIds = [
			...links.map((row) => row.kelasId),
			...(account?.kelasId ? [account.kelasId] : [])
		];
		if (!target || target.sekolahId !== account?.sekolahId || !classIds.includes(target.id))
			return { ids: new Set(), names: new Set(), rawNames: new Set() };

		const localRows = intiRows.filter((row) => row.kelasId === target.id);
		const localAgama = localRows.flatMap((row) => agamaKey(row.nama) ?? []);
		// Older PABP accounts use an agama ID from one class and separately list their teaching classes.
		const agama = new Set(localAgama.length ? localAgama : intiRows.flatMap((row) => {
			if (
				!target.semester?.isAktif || !target.tahunAjaran?.isAktif ||
				row.kelas.sekolahId !== target.sekolahId ||
				row.kelas.semesterId !== target.semesterId ||
				row.kelas.tahunAjaranId !== target.tahunAjaranId
			) return [];
			return agamaKey(row.nama) ?? [];
		}));
		if (target.semester?.isAktif && target.tahunAjaran?.isAktif && (localAgama.length || agama.size === 1)) {
			const local = await db.query.tableMataPelajaran.findMany({
				columns: { id: true, nama: true },
				where: eq(tableMataPelajaran.kelasId, target.id)
			});
			const seen = new Set(localRows.map((row) => row.id));
			for (const row of local) {
				const key = agamaKey(row.nama);
				if (key && !seen.has(row.id) && (agama.has(key) || agama.has(norm(agamaParentName)))) {
					localRows.push({ ...row, kelasId: target.id, kelas: target, dapodikPembelajaranId: null });
				}
			}
		}
		intiRows = localRows;
		ids.clear();
		for (const row of intiRows) ids.add(row.id);
	}

	const names = new Set<string>();
	const rawNames = new Set<string>();
	for (const row of intiRows) {
		names.add(norm(row.nama));
		rawNames.add((row.nama ?? '').trim());
		const parent = familyParentName(row.nama);
		if (parent && !targetKelasId) names.add(parent);
	}

	// Expand Dapodik families only for callers without a class scope.
	const subParents = targetKelasId ? [] : intiRows.filter((row) => row.dapodikPembelajaranId);
	const pasangan = subParents.map((row): SQL =>
		and(
			eq(tableMataPelajaran.kelasId, row.kelasId),
			eq(tableMataPelajaran.dapodikIndukPembelajaranId, row.dapodikPembelajaranId!)
		)!
	);
	if (pasangan.length) {
		const subs = await db.query.tableMataPelajaran.findMany({
			columns: { id: true, nama: true },
			where: or(...pasangan)
		});
		for (const sub of subs) {
			ids.add(sub.id);
			names.add(norm(sub.nama));
			rawNames.add((sub.nama ?? '').trim());
		}
	}

	return { ids, names, rawNames };
}

export async function bolehAksesMapel(
	user: NonNullable<RoleUser> & {
		id: number;
		mataPelajaranId?: number | null;
		waliKelasIds?: readonly number[];
	},
	mapel: Pick<MapelInti, 'id' | 'nama'>
): Promise<boolean> {
	const target = await db.query.tableMataPelajaran.findFirst({
		where: (m, { eq }) => eq(m.id, mapel.id),
		columns: { kelasId: true }
	});
	if (!target) return false;
	if (schoolWideAcademic(user) || user.waliKelasIds?.includes(target.kelasId)) return true;
	const akses = await getAksesMapelUser(user, target.kelasId);
	return akses.ids.has(mapel.id);
}
