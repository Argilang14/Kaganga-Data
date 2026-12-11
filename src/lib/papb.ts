const agamaAliases = {
	islam: ['islam'],
	kristen: ['kristen', 'protestan'],
	katolik: ['katolik', 'katholik', 'kathholik'],
	hindu: ['hindu'],
	buddha: ['buddha', 'budha', 'buddhist'],
	konghuchu: ['konghuchu', 'khonghucu', 'konghucu', 'khong hu cu'],
	kepercayaan: ['kepercayaan', 'penghayat', 'penghayat kepercayaan']
} as const;

type AgamaKey = keyof typeof agamaAliases;
const agamaKeys = new Map<string, AgamaKey>(
	(Object.keys(agamaAliases) as AgamaKey[]).flatMap((key) =>
		agamaAliases[key].map((alias) => [alias, key])
	)
);

function normalize(value: string | null | undefined) {
	return value?.trim().toLowerCase() ?? '';
}

export function muridAgamaKey(agama: string | null | undefined) {
	return agamaKeys.get(normalize(agama)) ?? null;
}

export function isPapbParent(nama: string | null | undefined) {
	return [
		'papb',
		'pabp',
		'papb umum',
		'pabp umum',
		'pendidikan agama',
		'pendidikan agama dan budi pekerti',
		'pendidikan agama dan budi pekerti (umum)'
	].includes(normalize(nama));
}

export function isPapbSubject(nama: string | null | undefined) {
	return /^(papb|pabp|pendidikan agama|pendidikan kepercayaan)\b/.test(normalize(nama));
}

export function papbVariantKey(nama: string | null | undefined) {
	const value = normalize(nama);
	if (/^pendidikan kepercayaan\b/.test(value)) return 'kepercayaan';
	const variant = /^(?:papb|pabp|pendidikan agama) (.+)$/.exec(value)?.[1];
	return muridAgamaKey(variant?.replace(/ dan budi pekerti$/, ''));
}

export function matchesPapbVariant(
	nama: string | null | undefined,
	agama: string | null | undefined
) {
	const key = papbVariantKey(nama);
	return key !== null && key === muridAgamaKey(agama);
}

export function papbAgamaValues(nama: string | null | undefined) {
	const key = papbVariantKey(nama);
	return key ? agamaAliases[key] : [];
}
