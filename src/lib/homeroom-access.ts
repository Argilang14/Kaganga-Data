import { hasRole } from './user-role.ts';
type HomeroomUser =
	| {
			type?: string | null;
            roles?: readonly string[] | null;
			waliKelasIds?: readonly number[];
	  }
	| null
	| undefined;

export const homeroomAcademicMenus = ['menu_kokurikuler', 'menu_ekstrakurikuler'] as const;

export function isHomeroomAcademicMenu(permission: string) {
	return homeroomAcademicMenus.some((menu) => menu === permission);
}

export function isHomeroomTeacher(user: HomeroomUser) {
	return (hasRole(user, 'user') || user?.type === 'wali_kelas') && !!user?.waliKelasIds?.length;
}

export function isTeachingClassPage(path: string) {
	return /^\/(intrakurikuler|asesmen-formatif|asesmen-sumatif|kelengkapan-rapor|kokurikuler|asesmen-kokurikuler)(\/|$)/.test(path);
}

export function isHomeroomPage(path: string) {
	return /^\/(murid|catatan-wali-kelas|status-akhir|nilai-akhir|kokurikuler|asesmen-kokurikuler|ekstrakurikuler|nilai-ekstrakurikuler|absen|akademik|cetak|cetak-raport|cetak-sr)(\/|$)/.test(
		path
	);
}
