<script lang="ts">
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	type Progress = { filled: number; total: number; missing: string[] };
	type Activity = Omit<
		NonNullable<PageProps['data']['completion']>['kokurikuler'][number],
		'tujuan'
	> & {
		tujuan?: string;
		dikosongkan?: number;
	};
	let dialog: HTMLDialogElement;
	let detail = $state<{ name: string; label: string; progress: Progress; href: string } | null>(
		null
	);

	function periodHref(periode: 'rts' | 'ras') {
		const params = new URLSearchParams(page.url.searchParams);
		params.set('periode', periode);
		return `?${params}`;
	}

	async function showDetail(name: string, label: string, progress: Progress, href: string) {
		detail = { name, label, progress, href };
		await tick();
		dialog.showModal();
	}
</script>

{#snippet badge(status: string)}
	<span
		class="badge badge-soft badge-sm whitespace-nowrap"
		class:badge-success={status === 'Lengkap'}
		class:badge-warning={status === 'Perlu dilengkapi'}
		class:badge-neutral={status !== 'Lengkap' && status !== 'Perlu dilengkapi'}>{status}</span
	>
{/snippet}

{#snippet progressCell(name: string, label: string, progress: Progress, href: string)}
	{#if progress.missing.length}
		<button
			type="button"
			class="btn btn-ghost btn-sm tabular-nums underline"
			aria-label={`${name}, ${label}: ${progress.missing.length} murid belum lengkap`}
			onclick={() => showDetail(name, label, progress, href)}
			>{progress.filled}/{progress.total}</button
		>
	{:else if progress.total}
		<span class="tabular-nums">{progress.filled}/{progress.total}</span>
	{:else}
		<span aria-label="Tanpa peserta">—</span>
	{/if}
{/snippet}

{#snippet activitySection(title: string, aspectLabel: string, rows: Activity[], extra: boolean)}
	<section aria-label={title} class="space-y-3">
		<h2 class="text-lg font-semibold">{title}</h2>
		{#if extra}
			<p class="text-base-content/70 text-sm">
				Progres dihitung dari peserta yang tercatat atau sudah memiliki nilai. Nilai yang sengaja
				dikosongkan ditampilkan tersendiri.
			</p>
		{/if}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (Allow keyboard scrolling within the table.) -->
		<div
			class="bg-base-100 overflow-x-auto rounded-md shadow-md"
			role="region"
			tabindex="0"
			aria-label={`Tabel ${title}`}
		>
			<table class="border-base-200 table min-w-[34rem] border">
				<thead>
					<tr>
						<th scope="col">Kegiatan</th>
						<th scope="col" class="text-center">{aspectLabel}</th>
						<th scope="col" class="text-center">Penilaian lengkap</th>
						{#if extra}<th scope="col" class="text-center">Dikosongkan</th>{/if}
						<th scope="col">Status</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as row (row.id)}
						{@const href = extra
							? `/nilai-ekstrakurikuler?kelas_id=${data.kelasAktif?.id}&ekstrakurikuler_id=${row.id}`
							: `/asesmen-kokurikuler?kelas_id=${data.kelasAktif?.id}&kokurikuler_id=${row.id}`}
						<tr>
							<th scope="row">
								<a class="link link-hover font-semibold" {href}>{row.nama}</a>
								{#if row.tujuan}<p
										class="text-base-content/70 mt-1 max-w-prose text-xs font-normal"
									>
										{row.tujuan}
									</p>{/if}
							</th>
							<td class="text-center tabular-nums">{row.aspek}</td>
							<td class="text-center"
								>{@render progressCell(row.nama, 'Penilaian', row.nilai, href)}</td
							>
							{#if extra}<td class="text-center tabular-nums">{row.dikosongkan ?? 0}</td>{/if}
							<td>{@render badge(row.status)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/snippet}

{#if data.kelasAktif && data.completion}
	<div class="min-w-0 space-y-6">
		<div class="alert alert-info alert-soft flex flex-wrap gap-x-2 gap-y-1">
			<strong>Kelas {data.kelasAktif.nama}</strong>
			<span>· {data.semester} ({data.year})</span>
		</div>

		<section aria-label="Intrakurikuler" class="space-y-3">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<h2 class="text-lg font-semibold">Intrakurikuler</h2>
				<div class="flex flex-wrap items-center gap-2">
					<span class="text-sm">Periode rapor</span>
					{#each [{ id: 'rts', label: 'Tengah Semester' }, { id: 'ras', label: 'Akhir Semester' }] as option (option.id)}
						<a
							href={periodHref(option.id as 'rts' | 'ras')}
							class="btn btn-sm"
							class:btn-active={data.period === option.id}
							aria-current={data.period === option.id ? 'true' : undefined}>{option.label}</a
						>
					{/each}
				</div>
			</div>
			{#if data.completion.intrakurikuler.length}
				<p class="text-base-content/70 text-sm">
					Angka menunjukkan jumlah murid yang sudah diisi. Pilih angka yang belum lengkap untuk
					melihat nama murid. Formatif dicatat sebagai progres pengisian.
				</p>
				<!-- svelte-ignore a11y_no_noninteractive_tabindex (Allow keyboard scrolling within the table.) -->
				<div
					class="bg-base-100 overflow-x-auto rounded-md shadow-md"
					role="region"
					tabindex="0"
					aria-label="Tabel kelengkapan intrakurikuler"
				>
					<table class="border-base-200 table min-w-[56rem] border">
						<thead>
							<tr>
								<th scope="col">Mata Pelajaran</th>
								<th scope="col">Guru Mapel</th>
								<th scope="col" class="text-center"><abbr title="Lingkup Materi">LM</abbr></th>
								<th scope="col" class="text-center"><abbr title="Tujuan Pembelajaran">TP</abbr></th>
								<th scope="col" class="text-center">Formatif</th>
								<th scope="col" class="text-center">Nilai Akhir</th>
								<th scope="col" class="text-center">Deskripsi Capaian</th>
								<th scope="col">Status</th>
							</tr>
						</thead>
						<tbody>
							{#each data.completion.intrakurikuler as row (row.id)}
								{@const kelas = data.kelasAktif.id}
								{@const sumatif = `/asesmen-sumatif?kelas_id=${kelas}&mapel_id=${row.id}`}
								{@const formatif = `/asesmen-formatif?kelas_id=${kelas}&mapel_id=${row.id}`}
								{@const tujuan = `/intrakurikuler/${row.id}/tp-rl?kelas_id=${kelas}`}
								<tr>
									<th scope="row"
										><a class="link link-hover font-semibold" href={tujuan}>{row.nama}</a></th
									>
									<td>{row.guru ?? '—'}</td>
									<td class="text-center tabular-nums">{row.lm}</td>
									<td class="text-center tabular-nums">{row.tp}</td>
									<td class="text-center"
										>{@render progressCell(row.nama, 'Formatif', row.formatif, formatif)}</td
									>
									<td class="text-center"
										>{@render progressCell(row.nama, 'Nilai Akhir', row.nilai, sumatif)}</td
									>
									<td class="text-center"
										>{@render progressCell(
											row.nama,
											'Deskripsi Capaian',
											row.deskripsi,
											sumatif
										)}</td
									>
									<td>{@render badge(row.status)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{:else}
				<div class="alert alert-soft">
					Mata pelajaran belum tersedia untuk kelas dan penugasan akun ini.
				</div>
			{/if}
		</section>

		{#if data.completion.kokurikuler.length}
			{@render activitySection('Kokurikuler', 'Dimensi', data.completion.kokurikuler, false)}
		{/if}
		{#if data.completion.ekstrakurikuler.length}
			{@render activitySection('Ekstrakurikuler', 'Tujuan', data.completion.ekstrakurikuler, true)}
		{/if}
	</div>
{:else}
	<div class="alert alert-info alert-soft">
		Pilih kelas di pojok kanan atas untuk melihat kelengkapan rapor.
	</div>
{/if}

<dialog bind:this={dialog} class="modal" aria-labelledby="report-completion-detail">
	<div class="modal-box max-w-lg">
		{#if detail}
			<h2 id="report-completion-detail" class="text-lg font-semibold">
				{detail.label} · {detail.name}
			</h2>
			<p class="text-base-content/70 mt-2 text-sm">
				{detail.progress.missing.length} dari {detail.progress.total} murid belum lengkap.
			</p>
			<ul class="mt-3 max-h-[45vh] list-disc space-y-1 overflow-auto pl-5 text-sm">
				{#each detail.progress.missing as name}
					<li>{name}</li>
				{/each}
			</ul>
			<div class="modal-action">
				<form method="dialog"><button class="btn btn-ghost">Tutup</button></form>
				<a class="btn btn-primary" href={detail.href} onclick={() => dialog.close()}
					>Buka Input Nilai</a
				>
			</div>
		{/if}
	</div>
	<form method="dialog" class="modal-backdrop">
		<button aria-label="Tutup rincian">Tutup</button>
	</form>
</dialog>
