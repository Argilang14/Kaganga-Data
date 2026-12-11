<script lang="ts">
	/* eslint-disable svelte/no-navigation-without-resolve -- URLSearchParams helpers and page navigation */
	import SvelteURLSearchParams from '$lib/svelte-helpers/url-search-params';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from '$lib/components/icon.svelte';
	import { searchQueryMarker } from '$lib/utils';
	import { onDestroy } from 'svelte';
	import LegerDownload from '$lib/components/LegerDownload.svelte';
	import { showModal } from '$lib/components/global-modal.svelte';
	import MartikulasiDetail from '$lib/components/nilai-akhir/MartikulasiDetail.svelte';

	let { data } = $props();
	let searchTerm = $state(data.page.search ?? '');
	let searchTimer: ReturnType<typeof setTimeout> | undefined;

	const daftarNilai = $derived(data.daftarNilai ?? []);
	const hasRows = $derived(daftarNilai.length > 0);
	const currentPage = $derived(data.page.currentPage ?? 1);
	const totalPages = $derived(Math.max(1, data.page.totalPages ?? 1));
	const pages = $derived.by(() => Array.from({ length: totalPages }, (_, index) => index + 1));
	const summary = $derived.by(() => {
		const s = (data.summary ?? {}) as Record<string, unknown>;
		const getNum = (k: string) => Number((s[k] ?? 0) as unknown) || 0;
		return {
			totalMurid: getNum('totalMurid'),
			totalMuridDinilai: getNum('totalMuridDinilai'),
			totalMapel: getNum('totalMapel'),
			totalEkstrakurikuler: getNum('totalEkstrakurikuler'),
			totalKokurikuler: getNum('totalKokurikuler')
		};
	});
	const kelasAktif = $derived(page.data.kelasAktif ?? null);
	const kelasAktifLabel = $derived.by(() => {
		if (!kelasAktif) return null;
		return kelasAktif.fase ? `${kelasAktif.nama} - ${kelasAktif.fase}` : kelasAktif.nama;
	});

	$effect(() => {
		if (searchTimer) return;
		const latestSearchTerm = data.page.search ?? '';
		if (searchTerm !== latestSearchTerm) {
			searchTerm = latestSearchTerm;
		}
	});

	function buildSearchUrl(rawValue: string) {
		const params = new SvelteURLSearchParams(page.url.search);
		const cleaned = rawValue.trim();
		const current = params.get('q') ?? '';
		const searchChanged = cleaned !== current;
		if (cleaned) {
			params.set('q', cleaned);
		} else {
			params.delete('q');
		}
		if (searchChanged) {
			params.delete('page');
		}
		const nextQuery = params.toString();
		const nextUrl = `${page.url.pathname}${nextQuery ? `?${nextQuery}` : ''}`;
		const currentUrl = `${page.url.pathname}${page.url.search}`;
		if (nextUrl === currentUrl) {
			return null;
		}
		return nextUrl;
	}

	async function applySearch(rawValue: string) {
		const target = buildSearchUrl(rawValue);
		if (!target) return;
		searchTimer = undefined;
		await goto(target, { replaceState: true, keepFocus: true });
	}

	function handleSearchInput(event: Event) {
		const value = (event.currentTarget as HTMLInputElement).value;
		searchTerm = value;
		if (searchTimer) {
			clearTimeout(searchTimer);
		}
		searchTimer = setTimeout(() => {
			searchTimer = undefined;
			void applySearch(value);
		}, 400);
	}

	function submitSearch(event: Event) {
		event.preventDefault();
		if (searchTimer) {
			clearTimeout(searchTimer);
		}
		searchTimer = undefined;
		void applySearch(searchTerm);
	}

	function buildPageUrl(pageNumber: number) {
		const params = new SvelteURLSearchParams(page.url.search);
		const sanitized = pageNumber < 1 ? 1 : pageNumber;
		if (sanitized <= 1) {
			params.delete('page');
		} else {
			params.set('page', String(sanitized));
		}
		const nextQuery = params.toString();
		const nextUrl = `${page.url.pathname}${nextQuery ? `?${nextQuery}` : ''}`;
		const currentUrl = `${page.url.pathname}${page.url.search}`;
		if (nextUrl === currentUrl) {
			return null;
		}
		return nextUrl;
	}

	async function gotoPage(pageNumber: number) {
		const target = buildPageUrl(pageNumber);
		if (!target) return;
		await goto(target, { replaceState: true, keepFocus: true });
	}

	function handlePageClick(pageNumber: number) {
		if (pageNumber === currentPage) return;
		void gotoPage(pageNumber);
	}

	function formatScore(value: number | null) {
		if (value == null) return '&mdash;';
		return value.toLocaleString('id-ID', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		});
	}

	onDestroy(() => {
		if (searchTimer) {
			clearTimeout(searchTimer);
		}
		searchTimer = undefined;
	});
</script>

{#if !kelasAktif}
	<div class="alert alert-warning alert-soft mb-6 flex items-center gap-3">
		<Icon name="warning" />
		<span>Pilih kelas aktif di bagian atas sebelum melihat rekapitulasi nilai akhir.</span>
	</div>
{/if}

<div class="grade-recap card bg-base-100 rounded-lg border border-none p-4 shadow-md">
	<div class="mb-4 flex flex-col gap-2 sm:flex-row sm:justify-between">
		<div>
			<h2 class="text-xl font-bold">Rekapitulasi Nilai Akhir</h2>
			{#if kelasAktifLabel}
				<p class="text-base-content/80 block text-sm">{kelasAktifLabel}</p>
			{/if}
		</div>
		<LegerDownload kelasId={kelasAktif?.id ?? null} />
	</div>

	<div class="grade-summary stats dark:bg-base-200 w-full shadow-md">
		<div class="stat">
			<div class="stat-title">Jumlah Murid</div>
			<div class="stat-value text-lg">{summary.totalMurid}</div>
			<div class="stat-desc">{summary.totalMuridDinilai} sudah dinilai</div>
		</div>
		<div class="stat">
			<div class="stat-title">Mapel Per Kelas</div>
			<div class="stat-value text-lg">{summary.totalMapel}</div>
			<div class="stat-desc text-wrap">Menghitung rata-rata per murid</div>
		</div>

		<div class="stat">
			<div class="stat-title">Kokurikuler</div>
			<div class="stat-value text-lg">{summary.totalKokurikuler}</div>
			<div class="stat-desc text-wrap">Jumlah kegiatan kokurikuler</div>
		</div>

		<div class="stat">
			<div class="stat-title">Ekstrakurikuler</div>
			<div class="stat-value text-lg">{summary.totalEkstrakurikuler}</div>
			<div class="stat-desc text-wrap">Jumlah kegiatan ekstrakurikuler</div>
		</div>
	</div>

	<form
		class="mt-4 flex flex-col gap-2 sm:flex-row"
		data-sveltekit-keepfocus
		data-sveltekit-replacestate
		onsubmit={submitSearch}
	>
		<!-- Cari nama murid -->
		<label class="input bg-base-200 dark:bg-base-300 w-full dark:border-none">
			<Icon name="search" />
			<input
				type="search"
				name="q"
				value={searchTerm}
				spellcheck="false"
				placeholder="Cari nama murid..."
				autocomplete="name"
				oninput={handleSearchInput}
			/>
		</label>
	</form>

	<div
		class="grade-table-scroll bg-base-100 dark:bg-base-200 mt-4 overflow-x-auto rounded-md shadow-md dark:shadow-none"
		role="region"
		aria-label="Tabel rekap nilai akhir"
		tabindex={hasRows ? 0 : undefined}
	>
		{#if hasRows}
			<table class="border-base-200 table min-w-[56rem] table-fixed border dark:border-none">
				<colgroup>
					<col class="w-24" />
					<col />
					<col class="w-40" />
					<col class="w-36" />
					<col class="w-44" />
					<col class="w-44" />
				</colgroup>
				<thead>
					<tr class="bg-base-200 dark:bg-base-300 text-base-content text-left font-bold">
						<th scope="col">Peringkat</th>
						<th scope="col" class="grade-name">Nama</th>
						<th scope="col">Rata-rata Intrakurikuler</th>
						<th scope="col">Level Martikulasi</th>
						<th scope="col">Rata-rata Kokurikuler</th>
						<th scope="col">Rata-rata Ekstrakurikuler</th>
					</tr>
				</thead>
				<tbody>
					{#each daftarNilai as murid (murid.id)}
						<tr>
							<td>{murid.peringkat}</td>
							<td class="grade-name">{@html searchQueryMarker(data.page.search, murid.nama)}</td>
							<td>
								<a
									class="btn btn-sm btn-soft items-center gap-3 shadow-none"
									title={`Lihat nilai akhir ${murid.nama}`}
									href={murid.detailHref}
								>
									<Icon name="eye" />
									{@html formatScore(murid.nilaiRataRata)}
									<div>
										{murid.jumlahMapelDinilai}
										{#if murid.totalMapelRelevan}
											<span>
												/&nbsp;{murid.totalMapelRelevan}
											</span>
										{/if}
									</div>
								</a>
							</td>
							<td>
								<button
									type="button"
									class="btn btn-sm btn-soft items-center gap-3 shadow-none"
									title={`Lihat nilai Martikulasi ${murid.nama}`}
									onclick={() =>
										showModal({
											title: 'Nilai Martikulasi',
											body: MartikulasiDetail,
											bodyProps: {
												nama: murid.nama,
												level: murid.levelMartikulasi,
												capaian: murid.capaianMartikulasi
											},
											dismissible: true
										})}
								>
									<Icon name="eye" />
									<span class="min-w-0 whitespace-normal">{murid.levelMartikulasi ?? '—'}</span>
								</button>
							</td>
							<td>
								<a
									class="btn btn-sm btn-soft items-center gap-3 shadow-none"
									title={`Lihat nilai akhir kokurikuler ${murid.nama}`}
									href={murid.kokDetailHref ??
										`/nilai-akhir/nilai-kokurikuler?murid_id=${murid.id}`}
								>
									<Icon name="eye" />
									<span class="min-w-0 whitespace-normal">{murid.kriteriaKokurikuler ?? '—'}</span>
									<div>
										{murid.jumlahKokurikulerDinilai}
										{#if murid.totalKokurikulerRelevan}
											<span>
												/&nbsp;{murid.totalKokurikulerRelevan}
											</span>
										{/if}
									</div>
								</a>
							</td>

							<td>
								<a
									class="btn btn-sm btn-soft items-center gap-3 shadow-none"
									title={`Lihat nilai akhir ekstrakurikuler ${murid.nama}`}
									href={murid.eksDetailHref ?? `/nilai-akhir/nilai-ekstra?murid_id=${murid.id}`}
								>
									<Icon name="eye" />
									<span class="min-w-0 whitespace-normal">{murid.kriteriaEkstrakurikuler ?? '—'}</span>
									<div>
										{murid.jumlahEkstrakurikulerDinilai}
										{#if murid.totalEkstrakurikulerRelevan}
											<span>
												/&nbsp;{murid.totalEkstrakurikulerRelevan}
											</span>
										{/if}
									</div>
								</a>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else}
			<p class="p-8 text-center italic opacity-60">Belum ada data nilai akhir untuk ditampilkan.</p>
		{/if}
	</div>

	<div class="join mx-auto mt-4">
		{#each pages as pageNumber (pageNumber)}
			<button
				type="button"
				class="join-item btn"
				class:btn-active={pageNumber === currentPage}
				disabled={pageNumber === currentPage && totalPages === 1}
				onclick={() => handlePageClick(pageNumber)}
			>
				{pageNumber}
			</button>
		{/each}
	</div>
</div>

<style>
	.grade-recap {
		container: grade-recap / inline-size;
	}

	.grade-summary {
		display: grid;
		grid-auto-flow: row;
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	.grade-summary .stat {
		min-width: 0;
		padding-inline: 1rem;
	}

	.grade-summary :is(.stat-title, .stat-desc) {
		white-space: normal;
	}

	.grade-name {
		overflow-wrap: anywhere;
	}

	.grade-table-scroll .btn {
		max-width: 100%;
		height: auto;
		gap: 0.5rem;
		padding-block: 0.375rem;
		text-align: start;
	}

	.grade-table-scroll:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	@container grade-recap (min-width: 42rem) {
		.grade-summary {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}

	@container grade-recap (min-width: 56rem) {
		.grade-recap .grade-table-scroll {
			overflow-x: clip;
		}
	}

	@container grade-recap (min-width: 75rem) {
		col:nth-child(n + 3) {
			width: 14%;
		}
	}

	@container grade-recap (min-width: 38rem) and (max-width: 56rem) {
		.grade-name {
			position: sticky;
			left: 0;
			z-index: 1;
			background: var(--color-base-100);
			border-inline-end: 1px solid var(--color-base-200);
		}

		thead .grade-name {
			background: var(--color-base-200);
		}
	}
</style>
