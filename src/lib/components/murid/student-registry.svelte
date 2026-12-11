<script lang="ts">
	import { page } from '$app/state';
	import { goto, invalidate } from '$app/navigation';
	import { deserialize } from '$app/forms';
	import { resolve } from '$app/paths';
	import StudentPlacement from './student-placement.svelte';
	import StudentHistory from './student-history.svelte';
	import StudentImportPanel from './student-import-panel.svelte';
	import { canManageStudentArchive, canPurgeStudent } from '$lib/murid-permissions';
	import { toast } from '$lib/components/toast.svelte';
	import MuridModals from './modals.svelte';
	import { modalRoute } from '$lib/utils';
	import { passiveStatusLabels } from '$lib/student-status';
	import Icon from '$lib/components/icon.svelte';
	import { showModal } from '$lib/components/global-modal.svelte';
	import type { RegistryStudent } from '$lib/server/student-registry';
	import './student-workspace.css';
	import '$lib/components/gender-row.css';
	import type { loadStudentRegistry } from '$lib/server/student-registry';
	import type { AcademicContext } from '$lib/server/db/academic';
	let { data }: { data: Awaited<ReturnType<typeof loadStudentRegistry>> } = $props();
	const registry = $derived(data.registry);
	const canPurge = $derived(registry.view === 'pasif' && canPurgeStudent(page.data.user));
	const canExchange = $derived(
		registry.view === 'pasif' && canManageStudentArchive(page.data.user)
	);
	let exchangeMenu: HTMLDetailsElement;
	let importPanel: StudentImportPanel;
	let purgingId = $state<number | null>(null);

	function closeExchangeMenu() {
		exchangeMenu.open = false;
	}

	async function purgeStudent(lifecycleId: number) {
		if (purgingId !== null) return;
		purgingId = lifecycleId;
		const form = new FormData();
		form.set('lifecycleIds', String(lifecycleId));
		const submit = async () => {
			const response = await fetch(`${resolve('/murid/pasif')}?/purge`, {
				method: 'POST',
				headers: { accept: 'application/json', 'x-sveltekit-action': 'true' },
				body: form
			});
			const result = deserialize(await response.text());
			if (result.type === 'success') return result.data;
			if (result.type === 'failure')
				throw new Error(String(result.data?.fail ?? 'Penghapusan gagal.'));
			throw new Error('Penghapusan gagal. Muat ulang halaman untuk memeriksa data murid.');
		};
		try {
			let data = await submit();
			const warning = data?.placementWarning as { nama: string; fingerprint: string } | undefined;
			if (warning) {
				if (
					!window.confirm(
						`${warning.nama} masih terdaftar di kelas atau asrama. Hapus permanen beserta data terkait?`
					)
				)
					return;
				form.set('placementFingerprint', warning.fingerprint);
				data = await submit();
			}
			if (data?.placementWarning)
				throw new Error('Penempatan berubah. Klik ikon hapus untuk mencoba lagi.');
			await invalidate('app:murid');
			toast(String(data?.message ?? 'Data murid dihapus permanen.'), 'success');
		} catch (cause) {
			toast(cause instanceof Error ? cause.message : 'Penghapusan gagal.', 'error');
		} finally {
			purgingId = null;
		}
	}
	const activeRoom = $derived(page.data.asramaAktif);
	const academicContext = $derived(page.data.academicContext as AcademicContext | null);
	const activeYear = $derived(
		academicContext?.tahunAjaranList.find((year) =>
			year.semester.some((semester) => semester.id === academicContext.activeSemesterId)
		)
	);
	const activeSemester = $derived(
		activeYear?.semester.find((semester) => semester.id === academicContext?.activeSemesterId)
	);
	function pageHref(number: number) {
		const params = new URLSearchParams(page.url.search);
		params.set('page', String(number));
		const pathname = (
			{
				semua: '/murid/semua',
				pasif: '/murid/pasif',
				asrama: '/murid/asrama',
				kelas: '/murid'
			} as const
		)[registry.view];
		return `${pathname}?${params}` as const;
	}
	const statusLabels: Record<string, string> = {
		...passiveStatusLabels,
		aktif: 'Aktif',
		pindah: 'Pindah sekolah',
		keluar: 'Keluar sekolah',
		alumni: 'Alumni'
	};
	function showHistory(student: RegistryStudent) {
		showModal({
			title: 'Riwayat murid',
			body: StudentHistory,
			bodyProps: { student },
			dismissible: true,
			onNeutral: { label: 'Tutup' }
		});
	}
</script>

{#if registry.view === 'asrama'}
	<div class="alert alert-info alert-soft mb-6 flex items-center gap-3" role="status">
		<Icon name="info" />
		<span>
			{#if activeRoom}
				Menampilkan murid untuk <strong
					>{activeRoom.asrama === activeRoom.nama
						? activeRoom.nama
						: `${activeRoom.asrama} / ${activeRoom.nama}`}</strong
				>
			{:else}
				Pilih asrama melalui menu di pojok kanan atas
			{/if}
			{#if activeSemester}
				· <strong>{activeSemester.nama}</strong> ({activeYear?.nama}){/if}.
		</span>
	</div>
{/if}

<section
	class="student-workspace rounded-lg bg-base-100 p-4 shadow-md"
	class:student-dorm-workspace={registry.view === 'asrama'}
>
	<header class="mb-5 flex flex-wrap items-start justify-between gap-4">
		<div class="min-w-0">
			<h2 class="text-xl font-bold">{data.meta.title}</h2>
			<p class="mt-1 text-sm text-base-content/70">
				{#if registry.view === 'semua'}Data murid aktif dan nonaktif, beserta riwayat penempatannya.
				{:else if registry.view === 'pasif'}Murid yang belum mendapat kelas, menunggu naik atau
					pindah kelas, atau berstatus nonaktif.
				{:else}Daftar penghuni sesuai asrama yang dipilih.{/if}
			</p>
		</div>
		{#if registry.view === 'pasif' && registry.canManage}
			<div class="flex shrink-0 max-sm:w-full">
				<a
					class="btn btn-soft shadow-none max-sm:flex-1"
					class:rounded-r-none={canExchange}
					href={resolve('/murid/form')}><Icon name="plus" />Tambah murid</a
				>
				{#if canExchange}
					<details class="dropdown dropdown-end" bind:this={exchangeMenu}>
						<summary
							class="btn btn-soft rounded-l-none shadow-none"
							aria-label="Menu impor dan unduh data murid"
							title="Menu impor dan unduh data murid"><Icon name="down" /></summary
						>
						<ul
							class="dropdown-content menu bg-base-100 border-base-300 z-30 mt-2 w-56 rounded-lg border p-2 shadow-lg"
						>
							<li>
								<a
									href={resolve('/api/rapor/import-siswa-kelas-template?scope=pasif')}
									download
									onclick={closeExchangeMenu}><Icon name="download" />Unduh template Excel</a
								>
							</li>
							<li>
								<button
									type="button"
									disabled={!registry.semester}
									title={registry.semester
										? undefined
										: 'Atur semester di Data Raport sebelum mengimpor murid.'}
									onclick={() => {
										closeExchangeMenu();
										importPanel.openFilePicker();
									}}><Icon name="import" />Impor data murid</button
								>
							</li>
							<li>
								<a
									href={resolve('/api/rapor/unduh-data-siswa?scope=pasif')}
									download
									onclick={closeExchangeMenu}><Icon name="export" />Unduh data Excel</a
								>
							</li>
							<li>
								<a
									href={resolve('/api/rapor/unduh-data-siswa?scope=pasif&format=csv')}
									download
									onclick={closeExchangeMenu}><Icon name="export" />Unduh data CSV</a
								>
							</li>
						</ul>
					</details>
				{/if}
			</div>
		{:else if registry.view === 'asrama' && registry.canManage}<StudentPlacement {registry} />{/if}
	</header>

	{#if canExchange}
		<StudentImportPanel
			bind:this={importPanel}
			schoolId={registry.schoolId}
			semesterId={registry.semester ? String(registry.semester) : ''}
			enabled
			passive
		/>
	{/if}

	<form method="GET" class="student-toolbar mb-5">
		{#if registry.view === 'asrama' && registry.roomId}
			<input type="hidden" name="kamar_id" value={registry.roomId} />
		{/if}
		<label class="fieldset student-search min-w-0">
			<span class="fieldset-legend">Cari murid</span>
			<span class="input flex w-full items-center gap-2"
				><Icon name="search" /><input
					type="search"
					name="q"
					value={registry.query}
					placeholder="Nama, NIS, atau NISN"
				/></span
			>
		</label>
		{#if registry.view === 'pasif'}<label class="fieldset w-full sm:w-60"
				><span class="fieldset-legend">Status</span><select
					class="select w-full"
					name="status"
					value={registry.statusFilter}
					><option value="">Semua status</option
					>{#each Object.entries(statusLabels) as [value, label] (value)}<option {value}
							>{value === 'aktif' ? 'Belum mendapat kelas' : label}</option
						>{/each}</select
				></label
			>{/if}
		<button class="btn btn-soft" type="submit">Cari</button>
	</form>

	<div class="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
		<p>
			<strong>{registry.total}</strong>
			<span class="text-base-content/70">murid{registry.query ? ' ditemukan' : ''}</span>
		</p>
		{#if registry.total}<span class="text-base-content/60"
				>{(registry.page - 1) * 20 + 1}–{Math.min(registry.page * 20, registry.total)} dari {registry.total}</span
			>{/if}
	</div>
	{#if registry.students.length}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to horizontally scrollable table.) -->
		<div
			class="student-table-scroll"
			tabindex="0"
			role="region"
			aria-label={'Tabel ' + data.meta.title}
		>
			<table class="table student-table">
				<colgroup
					><col class="student-number" /><col /><col class="student-status" /><col
						class="student-class"
					/><col class="student-dorm" />{#if registry.view === 'asrama'}<col
							class="student-caregiver"
						/>{/if}<col class="student-actions" /><col class="student-row-actions" /></colgroup
				>
				<thead
					><tr
						><th scope="col">No</th><th scope="col">Nama murid</th><th scope="col">Status</th><th
							scope="col">Kelas</th
						><th scope="col">Asrama</th>{#if registry.view === 'asrama'}<th scope="col"
								>Wali Asuh</th
							>{/if}<th scope="col" class="text-right">Riwayat</th><th scope="col">Aksi</th></tr
					></thead
				>
				<tbody>
					{#each registry.students as student, index (student.id)}
						{@const waitingForClass =
							registry.view === 'pasif' && student.status === 'aktif' &&
							student.kelas_id === null && !student.placement_status}
						{@const waitingForDorm =
							student.status === 'aktif' && !student.review && student.waiting_dorm_placement === 1}
						<tr data-gender={student.jenis_kelamin}>
							<td class="text-base-content/60">{(registry.page - 1) * 20 + index + 1}</td>
							<td
								><a
									class="font-semibold hover:text-primary hover:underline"
									href={resolve(`/murid/${student.id}`)}>{student.nama}</a
								>
								{#if student.jenis_kelamin === 'L' || student.jenis_kelamin === 'P'}
									<span class="sr-only"
										>{student.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'}</span
									>
								{/if}
								<div class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-base-content/60">
									<span>NIS: {student.nis || '—'}</span><span>NISN: {student.nisn || '—'}</span>
								</div></td
							>
							<td
								><span
									class="badge badge-sm badge-soft h-auto py-1 text-left whitespace-normal"
									class:badge-success={student.status === 'aktif' &&
										!student.review &&
										!student.placement_status &&
										!waitingForDorm &&
										!waitingForClass}
									class:badge-warning={student.review === 1 ||
										!!student.placement_status ||
										waitingForDorm ||
										waitingForClass ||
										student.status === 'pindah'}
									class:badge-neutral={student.status === 'keluar' || student.status === 'alumni'}
									>{student.review
										? 'Periksa identitas'
										: waitingForDorm && !student.placement_status
											? passiveStatusLabels.pindah_asrama
											: waitingForClass
											? 'Belum mendapat kelas'
											: (statusLabels[student.placement_status ?? student.status] ??
												student.status)}</span
								>{#if waitingForDorm && student.placement_status}
									<span class="badge badge-sm badge-warning badge-soft mt-1 h-auto py-1 text-left whitespace-normal">
										{passiveStatusLabels.pindah_asrama}
									</span>
								{/if}{#if student.tanggal_status}<p class="mt-1 text-xs text-base-content/60">
										{student.tanggal_status}
									</p>{/if}{#if student.alasan}<p
										class="mt-1 line-clamp-2 text-xs break-words text-base-content/60"
										title={student.alasan}
									>
										{student.alasan}
									</p>{/if}</td
							>
							<td class={!student.kelas ? 'text-base-content/55' : ''}
								>{student.kelas ??
									'Belum ditempatkan'}{#if !student.kelas && student.classHistory[0]}<p
										class="mt-1 text-xs text-base-content/60"
									>
										Terakhir: {student.classHistory[0].kelas_snapshot}
									</p>{/if}</td
							>
							<td class={!student.asrama ? 'text-base-content/55' : ''}
								>{student.asrama?.replace(/^(.+) \/ \1$/, '$1') ??
									'Belum ditempatkan'}{#if !student.asrama && student.dormHistory[0]}<p
										class="mt-1 text-xs text-base-content/60"
									>
										Terakhir: {student.dormHistory[0].asrama}
									</p>{/if}</td
							>
							{#if registry.view === 'asrama'}
								<td class={!student.wali_asuh ? 'text-base-content/55' : ''}
									>{student.wali_asuh || 'Belum ditentukan'}</td
								>
							{/if}
							<td class="text-right"
								><button
									class="btn btn-sm btn-soft"
									type="button"
									aria-label={'Riwayat ' + student.nama}
									onclick={() => showHistory(student)}>Riwayat</button
								></td
							>
							<td>
								<div class="flex flex-row">
									<a
										class="btn btn-sm btn-soft pointer-events-auto shadow-none"
										class:rounded-r-none={registry.view === 'asrama' ||
											(canPurge && !!student.lifecycle_id)}
										href={resolve(`/murid/${student.id}?student_view=${registry.view}`)}
										use:modalRoute={'detail-murid'}
										title="Lihat detail murid"
										aria-label={'Lihat detail ' + student.nama}><Icon name="eye" /></a
									>
									{#if registry.view === 'asrama' && student.canPassivate}
										<a
											class="btn btn-sm btn-error btn-soft rounded-l-none shadow-none"
											href={resolve(`/murid/${student.id}/delete?student_view=asrama`)}
											use:modalRoute={'delete-murid'}
											title="Jadikan pasif murid"
											aria-label={'Jadikan pasif ' + student.nama}><Icon name="archive" /></a
										>
									{:else if registry.view === 'asrama'}
										<button
											type="button"
											class="btn btn-sm btn-disabled rounded-l-none shadow-none"
											disabled
											aria-disabled="true"
											title="Anda tidak memiliki izin menjadikan murid ini pasif"
											aria-label={'Jadikan pasif ' + student.nama}><Icon name="archive" /></button
										>
									{/if}
									{#if canPurge && student.lifecycle_id}
										<button
											type="button"
											class="btn btn-sm btn-error btn-soft rounded-l-none shadow-none"
											aria-label={`Hapus Permanen ${student.nama}`}
											title="Hapus permanen"
											disabled={purgingId !== null}
											onclick={() => purgeStudent(student.lifecycle_id!)}
											>{#if purgingId === student.lifecycle_id}<span
													class="loading loading-spinner loading-xs"
												></span>{:else}<Icon name="del" />{/if}</button
										>
									{/if}
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="mt-2 text-xs text-base-content/60 xl:hidden">
			Geser tabel untuk melihat seluruh kolom.
		</p>
	{:else}
		<div class="rounded-lg border border-base-300 px-4 py-12 text-center" role="status">
			<Icon name="users" class="mx-auto mb-3 size-8 text-base-content/40" />
			<p class="font-semibold">
				{registry.view === 'asrama' && !registry.roomId
					? 'Pilih asrama terlebih dahulu'
					: registry.query
						? 'Murid tidak ditemukan'
						: 'Belum ada murid'}
			</p>
			<p class="mt-1 text-sm text-base-content/60">
				{registry.view === 'asrama' && !registry.roomId
					? 'Gunakan pilihan asrama di pojok kanan atas untuk menampilkan penghuninya.'
					: registry.query
						? 'Coba nama atau nomor identitas lainnya.'
						: registry.view === 'pasif'
							? 'Gunakan Tambah murid untuk mulai mengisi data.'
							: 'Data akan tampil setelah murid ditambahkan atau ditempatkan.'}
			</p>
		</div>
	{/if}
	<footer class="mt-4 flex flex-wrap items-center justify-between gap-3">
		<span class="text-sm text-base-content/65"
			>Halaman {registry.page} dari {registry.pageCount}</span
		>
		<div class="join">
			<button
				class="btn btn-sm join-item"
				disabled={registry.page <= 1}
				onclick={() => goto(resolve(pageHref(registry.page - 1)))}>Sebelumnya</button
			><button
				class="btn btn-sm join-item"
				disabled={registry.page >= registry.pageCount}
				onclick={() => goto(resolve(pageHref(registry.page + 1)))}>Berikutnya</button
			>
		</div>
	</footer>
</section>

<MuridModals formSubmitting={false} submitBulkDelete={(event) => event.preventDefault()} />
