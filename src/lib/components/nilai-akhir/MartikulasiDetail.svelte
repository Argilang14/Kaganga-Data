<script lang="ts">
	import { martikulasiAspekAkademik, martikulasiAspekKarakter } from '$lib/martikulasi';

	let {
		nama,
		level,
		capaian
	}: {
		nama: string;
		level: string | null;
		capaian: Record<string, string | null>;
	} = $props();

	const kelompok = [
		{ label: 'Akademik', aspek: martikulasiAspekAkademik },
		{ label: 'Asrama', aspek: martikulasiAspekKarakter }
	];
	const labelAsrama: Record<string, string> = {
		keagamaan_akhlak: 'Keagamaan',
		kepemimpinan_kesamaptaan: 'Kepemimpinan',
		sosial_kepribadian: 'Keterampilan',
		kemandirian_keasramaan: 'Kemandirian'
	};
</script>

<p class="font-semibold">{nama}</p>
<p class="mt-1 text-sm">Level Martikulasi: {level ?? 'Belum ditentukan'}</p>

{#each kelompok as bagian (bagian.label)}
	<h4 class="mt-4 mb-2 font-semibold">{bagian.label}</h4>
	<div class="border-base-300 overflow-x-auto rounded-md border">
		<table class="table table-sm">
			<thead>
				<tr class="bg-base-200">
					<th>Aspek</th>
					<th class="text-center">Capaian Akhir</th>
				</tr>
			</thead>
			<tbody>
				{#each bagian.aspek as aspek (aspek.kode)}
					<tr>
						<td>{labelAsrama[aspek.kode] ?? aspek.label}</td>
						<td class="text-center whitespace-pre-wrap break-words"
							>{capaian[aspek.kode]?.trim() || '—'}</td
						>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/each}
