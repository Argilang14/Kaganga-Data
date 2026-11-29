<script lang="ts">
	/* eslint-disable svelte/no-navigation-without-resolve -- local Set/URLSearchParams use and small navigation helpers */
	import { goto, invalidate, pushState } from '$app/navigation';
	import { page } from '$app/state';
	import FormEnhance from '$lib/components/form-enhance.svelte';
	import Icon from '$lib/components/icon.svelte';
	import { toast } from '$lib/components/toast.svelte';
	import { modalRoute, searchQueryMarker } from '$lib/utils';
	import { onDestroy } from 'svelte';
	import MuridModals from '$lib/components/murid/modals.svelte';
	import { canManageMurid } from '$lib/murid-permissions';
	import StudentPlacement from '$lib/components/murid/student-placement.svelte';
	import '$lib/components/murid/student-workspace.css';
	import '$lib/components/gender-row.css';

	type BulkModalData = {
		type: 'bulk';
		selectedMurids: {
			id: number;
			nama: string;
			nis: string;
			nisn: string;
		}[];
	};

	let { data } = $props();

	const canEdit = $derived.by(() => canManageMurid(page.data.user));
	let searchTerm = $state(data.page.search ?? '');
	let searchTimer: ReturnType<typeof setTimeout> | undefined;
	const currentPage = $derived.by(() => data.page.currentPage ?? 1);
	const totalPages = $derived.by(() => Math.max(1, data.page.totalPages ?? 1));
	const pages = $derived.by(() => Array.from({ length: totalPages }, (_, index) => index + 1));
	const exportKelas = $derived(
		data.daftarKelas.find((kelas) => String(kelas.id) === data.page.kelasId) ?? null
	);

	let selectedIds = $state<Set<number>>(new Set());
	const hasSelection = $derived.by(() => selectedIds.size > 0);
	const semuaDipilih = $derived.by(
		() => data.daftarMurid.length > 0 && selectedIds.size === data.daftarMurid.length
	);
	const selectedMurids = $derived.by(() =>
		data.daftarMurid.filter((murid) => selectedIds.has(murid.id))
	);

	$effect(() => {
		if (searchTimer) return;
		const latestSearchTerm = data.page.search ?? '';
		if (searchTerm !== latestSearchTerm) {
			searchTerm = latestSearchTerm;
		}
	});

	let selectAllCheckbox = $state<HTMLInputElement | null>(null);
	let formSubmitting = $state(false);
	let isBulkPhotoUploadOpen = $state(false);
	let dropdownToggle: HTMLButtonElement | null = $state(null);

	function handleSubmittingChange(value: boolean) {
		formSubmitting = value;
	}

	function openBulkPhotoUploadModal() {
		// Close dropdown first with small delay
		if (dropdownToggle) {
			dropdownToggle.blur();
		}
		// Open modal after dropdown closes
		setTimeout(() => {
			isBulkPhotoUploadOpen = true;
		}, 100);
	}

	function toggleSelect(id: number, checked: boolean) {
		const next = new Set(selectedIds);
		if (checked) {
			next.add(id);
		} else {
			next.delete(id);
		}
		selectedIds = next;
	}

	function toggleSelectAll(checked: boolean) {
		if (!data.daftarMurid.length) {
			selectedIds = new Set();
			return;
		}
		selectedIds = checked ? new Set(data.daftarMurid.map((murid) => murid.id)) : new Set<number>();
	}

	function openBulkDeleteModal() {
		if (!hasSelection) return;
		const modalData: BulkModalData = {
			type: 'bulk',
			selectedMurids: selectedMurids.map((murid) => ({
				id: murid.id,
				nama: murid.nama,
				nis: murid.nis,
				nisn: murid.nisn
			}))
		};
		pushState(`${page.url.pathname}${page.url.search}`, {
			modal: {
				name: 'delete-murid',
				data: modalData
			}
		});
	}

	import SvelteURLSearchParams from '$lib/svelte-helpers/url-search-params';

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

	function handleSearchInput(event: Event) {
		const value = (event.currentTarget as HTMLInputElement).value;
		searchTerm = value;
		if (searchTimer) {
			clearTimeout(searchTimer);
		}
		searchTimer = setTimeout(() => {
			void applySearch(value);
		}, 400);
	}

	function submitSearch(event: Event) {
		event.preventDefault();
		if (searchTimer) {
			clearTimeout(searchTimer);
			searchTimer = undefined;
		}
		void applySearch(searchTerm);
	}

	onDestroy(() => {
		if (searchTimer) {
			clearTimeout(searchTimer);
		}
	});

	function submitBulkDelete(event: Event) {
		event.preventDefault();
		const form = document.getElementById('form-bulk-delete') as HTMLFormElement | null;
		if (!form || formSubmitting) return;
		form.requestSubmit();
	}

	async function handleBulkDeleteSuccess({ data }: { data?: Record<string, unknown> }) {
		const countBefore = selectedIds.size;
		await invalidate('app:murid');
		selectedIds = new Set();
		const message =
			typeof data?.message === 'string' ? data.message : `${countBefore || 1} murid menjadi pasif`;
		toast({ message, type: 'success', persist: true });
		if (page.state.modal?.name === 'delete-murid') {
			history.back();
		}
	}

	$effect(() => {
		const validIds = new Set(data.daftarMurid.map((murid) => murid.id));
		if (!validIds.size && selectedIds.size) {
			selectedIds = new Set();
			return;
		}
		let changed = false;
		for (const id of selectedIds) {
			if (!validIds.has(id)) {
				changed = true;
				break;
			}
		}
		if (changed) {
			selectedIds = new Set([...selectedIds].filter((id) => validIds.has(id)));
		}
	});

	$effect(() => {
		if (selectAllCheckbox) {
			selectAllCheckbox.indeterminate =
				selectedIds.size > 0 && selectedIds.size < data.daftarMurid.length;
		}
	});

	const academicContext = $derived(data.academicContext ?? null);
	const activeSemester = $derived.by(() => {
		const context = academicContext;
		if (!context?.activeSemesterId) return null;
		for (const tahun of context.tahunAjaranList ?? []) {
			const match = tahun.semester.find((item) => item.id === context.activeSemesterId);
			if (match) {
				return {
					...match,
					tahunAjaranNama: tahun.nama
				};
			}
		}
		return null;
	});

	const kelasAktif = $derived(page.data.kelasAktif ?? null);
	const kelasAktifLabel = $derived.by(() => {
		if (!kelasAktif) return null;
		return kelasAktif.fase ? `${kelasAktif.nama} - ${kelasAktif.fase}` : kelasAktif.nama;
	});

	// Calculate offset for pagination numbering
	const offset = $derived((currentPage - 1) * data.page.perPage);
</script>

{#if academicContext?.activeSemesterId}
	<div class="alert alert-info alert-soft mb-6 flex items-center gap-3" role="status">
		<Icon name="info" />
		<span>
			Menampilkan murid untuk <strong>{kelasAktifLabel ?? 'kelas yang belum dipilih'}</strong>
			{#if activeSemester}
				· <strong>{activeSemester.nama}</strong> ({activeSemester.tahunAjaranNama}){/if}.
		</span>
	</div>
{/if}

{#if academicContext && !academicContext.activeSemesterId}
	<div class="alert alert-warning mb-6 flex items-center gap-3">
		<Icon name="warning" />
		<span>Setel semester aktif di menu Rapor untuk mulai mengelola data kelas per periode.</span>
	</div>
{/if}

<div class="student-workspace card bg-base-100 rounded-lg border border-none p-4 shadow-md">
	{#if data.identityReviewCount}
		<div class="alert alert-warning mb-4">
			<Icon name="warning" /><span
				>{data.identityReviewCount} murid menunggu pemeriksaan identitas lama.</span
			>{#if page.data.user?.type === 'admin' || page.data.user?.permissions?.includes('murid_arsip')}<a
					class="link"
					href="/murid/semua?view=arsip&perlu_periksa=1">Periksa identitas</a
				>{/if}
		</div>
	{/if}
	<div class="mb-6">
		<div class="flex flex-col sm:flex-row sm:justify-between">
			<div>
				<h2 class="text-xl font-bold">Murid Kelas</h2>
			</div>
			<!-- Tombol Tambah Manual (dipindahkan ke kanan judul) -->
			{#if hasSelection}
				<button
					class="btn btn-soft btn-error mt-4 shadow-none sm:mt-0"
					type="button"
					disabled={!hasSelection || formSubmitting || !canEdit}
					onclick={openBulkDeleteModal}
					title={!canEdit
						? 'Anda tidak memiliki izin menjadikan murid pasif'
						: hasSelection
							? 'Jadikan pasif murid terpilih'
							: 'Pilih murid terlebih dahulu'}
				>
					<Icon name="archive" />
					Jadikan pasif
				</button>
			{:else}
				<div
					class="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 max-sm:w-full sm:mt-0 sm:flex"
				>
					{#if canEdit}
						<div class="col-span-2 [&>button]:w-full sm:contents sm:[&>button]:w-auto">
							<StudentPlacement registry={data.registry} activeClassId={data.page.kelasId} />
						</div>
					{/if}
					{#if canEdit}
						<a class="btn btn-soft gap-2 shadow-none" href="/murid/pasif">
							<Icon name="users" />
							Murid Pasif
						</a>
					{:else}
						<button
							type="button"
							class="btn btn-disabled shadow-none"
							disabled
							title="Anda tidak memiliki izin untuk menambah murid"
						>
							<Icon name="plus" />
							Tambah Murid
						</button>
					{/if}
					<div class="dropdown dropdown-end">
						<button
							bind:this={dropdownToggle}
							type="button"
							aria-label="Opsi data murid"
							tabindex="0"
							class="btn btn-soft btn-square shadow-none"
						>
							<Icon name="down" />
						</button>
						<ul
							tabindex="-1"
							class="dropdown-content menu bg-base-100 rounded-box border-base-300 z-20 mt-2 w-50 border p-2 shadow-lg"
						>
							<li><a href="/murid/photos">Lihat Semua Foto</a></li>
							{#if canEdit}
								<li>
									<button type="button" onclick={openBulkPhotoUploadModal} class="text-left">
										Upload Semua Foto
									</button>
								</li>
							{/if}
							<li>
								<a href="/api/murid/download-excel?status=aktif" class="text-left">
									Download Murid Aktif
								</a>
							</li>
							{#if exportKelas}
								<li>
									<a
										href={`/api/murid/download-excel?status=aktif&kelas_id=${exportKelas.id}`}
										class="text-left">Download Kelas {exportKelas.nama}</a
									>
								</li>
							{/if}
							{#if page.data.user?.type === 'admin' || page.data.user?.permissions?.includes('murid_arsip')}
								<li><a href="/api/murid/download-excel?status=arsip">Download Murid Arsip</a></li>
								<li><a href="/api/murid/download-excel?status=semua">Download Semua Status</a></li>
							{/if}
						</ul>
					</div>
				</div>
			{/if}
		</div>
	</div>

	<form
		class="student-toolbar mb-4"
		data-sveltekit-keepfocus
		data-sveltekit-replacestate
		onsubmit={submitSearch}
	>
		<!-- Cari nama murid -->
		<label class="fieldset student-search min-w-0">
			<span class="fieldset-legend">Cari murid</span>
			<span class="input w-full">
				<Icon name="search" />
				<input
					type="search"
					name="q"
					aria-label="Cari murid kelas"
					value={searchTerm}
					spellcheck="false"
					placeholder="Cari nama murid..."
					autocomplete="name"
					oninput={handleSearchInput}
				/>
			</span>
		</label>
	</form>

	<FormEnhance
		id="form-bulk-delete"
		action="?/deleteSelected"
		submitStateChange={handleSubmittingChange}
		onsuccess={handleBulkDeleteSuccess}
		showToast={false}
	>
		{#snippet children({ submitting })}
			<!-- The table region is focusable so keyboard users can scroll it horizontally. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class="murid-table-scroll student-table-scroll bg-base-100 mt-4"
				tabindex="0"
				role="region"
				aria-label="Tabel data murid"
			>
				{#if data.daftarMurid.length > 0}
					<table
						class="murid-table student-table table"
						class:murid-table-populated={data.daftarMurid.length > 0}
					>
						{#if data.daftarMurid.length > 0}
							<colgroup>
								<col class="murid-col-select" /><col class="murid-col-number" />
								<col class="murid-col-name" /><col class="murid-col-religion" />
								<col /><col class="murid-col-date" /><col class="murid-col-caregiver" /><col
									class="murid-col-action"
								/>
							</colgroup>
						{/if}
						<!-- head -->
						<thead>
							<tr class="bg-base-200 dark:bg-base-300 text-base-content text-left font-bold">
								<th>
									<input
										type="checkbox"
										class="checkbox"
										bind:this={selectAllCheckbox}
										checked={semuaDipilih}
										onchange={(event) => toggleSelectAll(event.currentTarget.checked)}
										aria-label="Pilih semua murid"
										disabled={submitting}
									/>
								</th>
								<th>No</th>
								<th>Nama</th>
								<th>Agama</th>
								<th>Tempat Lahir</th>
								<th>Tanggal Lahir</th>
								<th>Wali Asuh</th>
								<th>Aksi</th>
							</tr>
						</thead>
						<tbody>
							{#each data.daftarMurid as murid, index (murid)}
								<tr data-gender={murid.jenisKelamin}>
									<td>
										<input
											type="checkbox"
											class="checkbox"
											name="muridIds"
											value={murid.id}
											checked={selectedIds.has(murid.id)}
											onchange={(event) => toggleSelect(murid.id, event.currentTarget.checked)}
											aria-label={`Pilih ${murid.nama}`}
											disabled={submitting}
										/>
									</td>
									<td>{offset + index + 1}</td>
									<td>
										{@html searchQueryMarker(data.page.search, murid.nama)}
										{#if murid.jenisKelamin === 'L' || murid.jenisKelamin === 'P'}
											<span class="sr-only"
												>{murid.jenisKelamin === 'L' ? 'Laki-laki' : 'Perempuan'}</span
											>
										{/if}
									</td>
									<td>{murid.agama}</td>
									<td>{murid.tempatLahir}</td>
									<td>{murid.tanggalLahir}</td>
									<td class={!murid.waliAsuhDisplay ? 'text-base-content/55' : ''}
										>{murid.waliAsuhDisplay ?? 'Belum ditentukan'}</td
									>
									<td>
										<div class="flex flex-row">
											<a
												class="btn btn-sm btn-soft pointer-events-auto rounded-r-none shadow-none"
												href="/murid/{murid.id}"
												use:modalRoute={'detail-murid'}
												title="Lihat detail murid"
												aria-label={`Lihat detail ${murid.nama}`}
											>
												<Icon name="eye" />
											</a>

											{#if canEdit}
												<a
													class="btn btn-sm btn-error btn-soft rounded-l-none shadow-none"
													href="/murid/{murid.id}/delete"
													use:modalRoute={'delete-murid'}
													title="Jadikan pasif murid"
													aria-label={`Jadikan pasif ${murid.nama}`}
												>
													<Icon name="archive" />
												</a>
											{:else}
												<button
													type="button"
													class="btn btn-sm btn-disabled rounded-l-none shadow-none"
													disabled
													title="Anda tidak memiliki izin untuk menghapus"
												>
													<Icon name="archive" />
												</button>
											{/if}
										</div>
									</td>
								</tr>
							{:else}
								<tr>
									<td class="text-center p-7" colspan="8">
										<em class="opacity-50">Belum ada data murid</em>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{:else}
					<div class="murid-empty text-base-content/60 p-7 text-center" role="status">
						Belum ada data murid
					</div>
				{/if}
			</div>
			{#if data.daftarMurid.length > 0}
				<p class="mt-2 text-xs text-base-content/60 xl:hidden">
					Geser tabel untuk melihat seluruh kolom.
				</p>
			{/if}
		{/snippet}
	</FormEnhance>
	<!-- pagination -->
	<div class="join mt-4 sm:mx-auto">
		{#each pages as pageNumber (pageNumber)}
			<button
				type="button"
				class="join-item btn pointer-events-auto"
				class:btn-active={pageNumber === currentPage}
				onclick={() => handlePageClick(pageNumber)}
				aria-current={pageNumber === currentPage ? 'page' : undefined}
			>
				{pageNumber}
			</button>
		{/each}
	</div>
</div>

<MuridModals {formSubmitting} {submitBulkDelete} bind:isBulkPhotoUploadOpen />

<style>
	.murid-table-scroll {
		container: murid-table / inline-size;
	}
	.murid-table-populated {
		min-width: 66rem;
		table-layout: fixed;
	}
	.murid-col-select,
	.murid-col-number {
		width: 3.25rem;
	}
	.murid-col-name {
		width: 24%;
	}
	.murid-col-religion {
		width: 7rem;
	}
	.murid-col-date {
		width: 9rem;
	}
	.murid-col-caregiver {
		width: 12rem;
	}
	.murid-col-action {
		width: 6.5rem;
	}
	.murid-table :is(th, td) {
		overflow-wrap: anywhere;
	}
	.murid-table td:last-child > div {
		flex-wrap: nowrap;
	}
	.murid-table-scroll:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}
	@container murid-table (min-width: 100rem) {
		.murid-col-name {
			width: 30rem;
		}
	}
	@media (max-width: 767px) {
		.murid-col-name {
			width: 12rem;
		}
	}
	@media (min-width: 390px) and (max-width: 767px) {
		.murid-table-populated :is(th, td):nth-child(3) {
			position: sticky;
			left: 0;
			z-index: 1;
			background: var(--gender-row-background, var(--color-base-100));
			border-right: 1px solid var(--color-base-200);
		}
		.murid-table-populated thead th:nth-child(3) {
			background: var(--color-base-200);
		}
	}
</style>
