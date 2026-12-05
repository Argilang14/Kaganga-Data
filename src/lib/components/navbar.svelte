<script lang="ts">
	import { isTeachingClassPage } from '$lib/homeroom-access';
	import { hasRole } from '$lib/user-role';
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { page } from '$app/state';
	import { canInputMartikulasi } from '$lib/martikulasi-access';
	import { onNavigate } from '$app/navigation';
	import DarkMode from '$lib/components/dark-mode.svelte';
	import Icon from '$lib/components/icon.svelte';
	import Task from '$lib/components/tasks.svelte';
	import { toast } from '$lib/components/toast.svelte';
	import { showModal } from '$lib/components/global-modal.svelte';
	import { onMount, type Component } from 'svelte';
	import { dormViewHref } from '$lib/dormitory';

	type NavbarProps = {
		stopServer?: () => void;
		stoppingServer?: boolean;
		logout?: () => void;
		loggingOut?: boolean;
	};

	// Minimal local type for the user object shape we reference here.
	type UserLike = {
		pegawaiName?: string;
		username?: string;
		permissions?: string[];
		type?:
			| 'admin'
			| 'user'
			| 'wali_kelas'
			| 'wali_asuh'
			| 'wali_asrama'
			| 'wali_murid'
			| 'tim_dapur'
			| 'tim_keamanan';
	};

	let {
		stopServer = () => {},
		stoppingServer = false,
		logout = () => {},
		loggingOut = false
	}: NavbarProps = $props();
	let showTasksPopup = $state(false);
	let taskPopupRef = $state<HTMLDivElement | null>(null);
	let taskButtonRef = $state<HTMLButtonElement | null>(null);
	let notificationCount = $state(0);
	const daftarKelas = $derived(page.data.daftarKelas ?? []);
	const kelasAktif = $derived(page.data.kelasAktif ?? null);
	const daftarAsrama = $derived(page.data.daftarAsrama ?? []);
	const asramaAktif = $derived(page.data.asramaAktif ?? null);
	const asramaContext = $derived(
		['/keasramaan', '/asesmen-keasramaan', '/catatan-wali-asrama', '/rekap-nilai-asrama'].some(
			(path) => page.url.pathname === path || page.url.pathname.startsWith(path + '/')
		) ||
			(page.url.pathname === '/cetak-raport' && page.url.searchParams.get('bagian') === 'asrama') ||
			page.url.pathname === '/murid/asrama' ||
			page.url.pathname === '/asrama' ||
			page.url.pathname.startsWith('/asrama/') ||
			page.url.pathname.startsWith('/pengasuhan/') ||
			page.url.pathname === '/administrasi/absensi/monitoring'
	);
	const user = $derived(page.data.user ?? null);
	const canViewNotifications = $derived(
		user?.type === 'admin' || user?.permissions?.includes('notifikasi_lihat') === true
	);
	const kelasAktifLabel = $derived.by(() => {
		if (!kelasAktif) return 'Pilih Kelas';
		return kelasAktif.fase ? `${kelasAktif.nama} - ${kelasAktif.fase}` : kelasAktif.nama;
	});
	const contextLabel = $derived(
		asramaContext && asramaAktif
			? asramaAktif.asrama === asramaAktif.nama
				? asramaAktif.nama
				: `${asramaAktif.asrama} / ${asramaAktif.nama}`
			: asramaContext
				? 'Pilih Asrama'
				: kelasAktifLabel
	);

	// Human-readable display name for current user (prefer pegawaiName if available)
	const displayUserName = $derived.by(() => {
		if (!user) return null;
		// use runtime field `pegawaiName` if the server provided it, otherwise fall back to username
		return (user as UserLike)?.pegawaiName ?? (user as UserLike)?.username ?? null;
	});

	// Whether current user can stop the server (client-side guard)
	// Allow users who explicitly have the `server_stop` permission, or
	// any user of type 'admin' (administrators can stop the server by default).
	const canStopServer = $derived.by(() => {
		if (!user) return false;
		// Admins should be allowed regardless of explicit permissions
		if ((user as UserLike).type === 'admin') return true;
		const perms = (user as UserLike)?.permissions ?? [];
		return Array.isArray(perms) ? perms.includes('server_stop') : false;
	});

	import SvelteURLSearchParams from '$lib/svelte-helpers/url-search-params';
	import { resolveHelpFile } from '$lib/help-maps';

	function buildKelasHref(kelasId: number) {
		const params = new SvelteURLSearchParams(page.url.search);
		params.set('kelas_id', String(kelasId));
		if (page.url.pathname === '/murid') params.delete('page');
		const query = params.toString();
		return query ? `${page.url.pathname}?${query}` : page.url.pathname;
	}

	function hasPindahPermission() {
		if (isTeachingClassPage(page.url.pathname) && hasRole(user, 'user')) return true;
		if (page.url.pathname === '/asesmen-martikulasi' && canInputMartikulasi(user)) return true;
		if (user?.type === 'wali_asuh' || user?.type === 'wali_asrama') return true;
		const perms = user?.permissions ?? [];
		return perms.includes('kelas_pindah');
	}

	function handleKelasClick(e: MouseEvent) {
		if (hasPindahPermission()) {
			// allow navigation
			return;
		}
		// prevent navigation and show logout confirmation modal
		e.preventDefault();
		showModal({
			title: 'Konfirmasi Keluar',
			body: 'Anda tidak mempunyai akses untuk Pindah Kelas secara langsung, silahkan login ulang ke kelas yang dituju. Keluar sekarang?',
			dismissible: true,
			onPositive: {
				label: 'Keluar',
				icon: 'export',
				action: ({ close }: { close: () => void }) => {
					close();
					logout();
				}
			},
			onNegative: { label: 'Batal', icon: 'close' }
		});
	}

	/**
	 * Return an excerpt of `text` limited to `limit` characters.
	 * If text is shorter than or equal to limit, return it unchanged.
	 */
	function excerpt(text: string | null | undefined, limit = 16) {
		if (!text) return text;
		return text.length > limit ? text.slice(0, limit) + '…' : text;
	}

	async function getHelpPage(fileName: string) {
		const page = await import(`../../docs/help/${fileName}.md`);
		return {
			meta: page.metadata as { title: string },
			ContentPage: page.default as Component
		};
	}
	function toggleTasksPopup() {
		showTasksPopup = !showTasksPopup;
	}
	function closeTasksPopup(restoreFocus = false) {
		showTasksPopup = false;
		if (restoreFocus) taskButtonRef?.focus();
	}
	onNavigate(() => closeTasksPopup());
	function toggleMobileDrawer() {
		const drawer = document.getElementById('my-drawer-2') as HTMLInputElement | null;
		if (drawer) drawer.checked = !drawer.checked;
	}

	async function refreshNotificationCount() {
		if (!canViewNotifications) {
			notificationCount = 0;
			return;
		}
		try {
			const response = await fetch('/api/notifikasi/ringkasan');
			if (!response.ok) return;
			const payload = (await response.json()) as { total?: number };
			notificationCount = Math.max(0, Number(payload.total ?? 0));
		} catch {
			// Navbar tetap dapat digunakan saat ringkasan belum tersedia.
		}
	}

	onMount(() => {
		const handleEscape = (event: KeyboardEvent) => {
			if (event.key === 'Escape' && showTasksPopup) {
				closeTasksPopup(true);
			}
		};
		const handlePointerDown = (event: PointerEvent) => {
			if (!showTasksPopup) return;
			const target = event.target as Node | null;
			if (!target) return;
			if (taskPopupRef?.contains(target) || taskButtonRef?.contains(target)) return;
			showTasksPopup = false;
		};

		document.addEventListener('pointerdown', handlePointerDown, true);
		document.addEventListener('keydown', handleEscape);
		void refreshNotificationCount();
		const refreshTimer = window.setInterval(() => void refreshNotificationCount(), 60_000);
		return () => {
			document.removeEventListener('pointerdown', handlePointerDown, true);
			document.removeEventListener('keydown', handleEscape);
			window.clearInterval(refreshTimer);
		};
	});
	async function showHelp() {
		const pathname = page.url.pathname.replace(/\/+$/, '') || '/';
		const fileName = resolveHelpFile(pathname);
		if (!fileName) {
			toast(
				`Tombol ini berfungsi untuk menampilkan petunjuk penggunaan.<br />` +
					`Silahkan klik salah satu menu lalu klik lagi tombol ini.`
			);
			return;
		}
		const result = await getHelpPage(fileName);
		showModal({
			title: result.meta.title,
			body: result.ContentPage,
			dismissible: true
		});
	}
</script>

<div class="app-navbar navbar bg-base-100 border-base-200 sticky top-0 z-50 min-w-0">
	<div class="flex-none lg:hidden">
		<button
			type="button"
			aria-label="Buka menu"
			title="Buka menu"
			class="btn btn-square btn-ghost drawer-button"
			onclick={toggleMobileDrawer}
		>
			<span class="text-lg">
				<Icon name="menu-drawer" />
			</span>
		</button>
	</div>

	<span
		class="app-navbar-title mx-1 min-w-0 flex-1 truncate px-2 text-base font-bold sm:mx-2 sm:text-lg"
		>{page.data.meta?.title || ''}</span
	>
	<div class="ml-auto min-w-0 flex-none">
		<ul class="app-navbar-actions flex items-center px-1">
			{#if canViewNotifications}
				<!-- Pusat Notifikasi -->
				<li class="relative">
					<a
						class="btn btn-ghost btn-circle relative shadow-none"
						class:btn-active={page.url.pathname === '/notifikasi'}
						href="/notifikasi"
						aria-label={notificationCount > 0
							? `Pusat Notifikasi, ${notificationCount} pemberitahuan`
							: 'Pusat Notifikasi'}
						title="Pusat Notifikasi"
						onclick={() => (showTasksPopup = false)}
					>
						<span class="text-xl">
							<Icon name="bell" />
						</span>
						{#if notificationCount > 0}
							<span
								class="badge badge-error absolute -top-0.5 -right-1 h-5 min-w-5 border-2 border-base-100 px-1 text-[0.65rem] font-bold text-white"
								aria-hidden="true"
							>
								{notificationCount > 99 ? '99+' : notificationCount}
							</span>
						{/if}
					</a>
				</li>
			{/if}
			<!-- Daftar Tugas -->
			<li class="relative">
				<button
					bind:this={taskButtonRef}
					class="btn btn-ghost btn-circle shadow-none"
					class:btn-active={showTasksPopup}
					aria-label="Daftar Tugas"
					aria-expanded={showTasksPopup}
					aria-controls={showTasksPopup ? 'app-task-popup' : undefined}
					title="Daftar Tugas"
					onclick={toggleTasksPopup}
				>
					<span class="text-xl">
						<Icon name="check" />
					</span>
				</button>

				{#if showTasksPopup}
					<div
						id="app-task-popup"
						bind:this={taskPopupRef}
						class="app-task-popup bg-base-100 border-base-300 border p-0 shadow-xl"
					>
						<Task variant="popup" />
					</div>
				{/if}
			</li>
			<!-- Dark Mode -->
			<li>
				<DarkMode />
			</li>

			<!-- Help -->
			<li>
				<button
					class="btn btn-ghost btn-circle shadow-none"
					aria-label="Bantuan"
					title="Petunjuk"
					onclick={showHelp}
				>
					<span class="text-xl">
						<Icon name="question" />
					</span>
				</button>
			</li>

			<!-- Dropdown ganti kelas -->
			<li class="ml-1 sm:ml-2">
				<div class="dropdown dropdown-end">
					<button
						type="button"
						aria-label={`Pilih kelas atau asrama: ${contextLabel}`}
						title="Pilih kelas atau asrama"
						onclick={(event) => event.currentTarget.focus()}
						class="btn btn-soft app-class-switcher rounded-full shadow-none"
					>
						<span class="hidden sm:block">{excerpt(contextLabel, 16)}</span>
						<Icon name="users" class="sm:hidden" />
						<Icon name="select" class="hidden sm:block" />
					</button>
					<ul
						class="app-class-menu border-base-300 menu dropdown-content bg-base-100 ring-opacity-5 z-1 mt-2 mr-1 w-72 max-w-[calc(100vw-1rem)] origin-top-right rounded-lg border p-4 shadow-xl"
					>
						<!-- alert akun admin -->
						{#if user?.type === 'admin'}
							<div role="alert" class="alert alert-info mb-4">
								<Icon name="info" />
								<span>Login sebagai <strong>Admin</strong></span>
							</div>
						{:else if user?.type === 'user'}
							<div role="alert" class="alert alert-info mb-4">
								<Icon name="info" />
								<span>
									<strong>{displayUserName}</strong> - Guru Mapel
								</span>
							</div>
						{:else if user?.type === 'wali_asuh'}
							<div role="alert" class="alert alert-info mb-4">
								<Icon name="info" />
								<span>
									<strong>{displayUserName}</strong> - Wali Asuh
								</span>
							</div>
						{:else if user?.type === 'wali_asrama'}
							<div role="alert" class="alert alert-info mb-4">
								<Icon name="info" />
								<span><strong>{displayUserName}</strong> - Wali Asrama</span>
							</div>
						{:else if user?.type === 'wali_kelas'}
							<div role="alert" class="alert alert-info mb-4">
								<Icon name="info" />
								<span><strong>{displayUserName}</strong> - Wali Kelas</span>
							</div>
						{:else if user?.type === 'tim_dapur'}
							<div role="alert" class="alert alert-info mb-4">
								<Icon name="info" />
								<span><strong>{displayUserName}</strong> - Tim Dapur</span>
							</div>
						{:else if user?.type === 'tim_keamanan'}
							<div role="alert" class="alert alert-info mb-4">
								<Icon name="info" />
								<span><strong>{displayUserName}</strong> - Tim Keamanan</span>
							</div>
						{/if}

						{#if page.data.assignmentSummary}
							<p class="text-base-content/65 mb-4 text-sm break-words">
								{page.data.assignmentSummary}
							</p>
						{/if}

						<div class="flex items-center gap-4">
							<div
								class="bg-base-300 dark:bg-base-200 flex h-14 w-14 items-center justify-center rounded-full"
							>
								<Icon name="user" class="text-4xl" />
							</div>
							<div class="flex flex-col gap-1">
								<!-- Nama wali kelas -->
								<p class="text-base-content text-sm font-semibold">
									{kelasAktif?.waliKelas?.nama ?? 'Belum ada wali kelas'}
								</p>
								<!-- Nama kelas -->
								<p class="text-base-content/70 text-xs">{kelasAktifLabel}</p>
							</div>
						</div>

						{#if daftarKelas.length}
							<details
								class="bg-base-300 dark:bg-base-200 collapse-plus collapse mt-6 rounded-b-none"
							>
								<!-- opsi pindah kelas -->
								<summary class="collapse-title font-semibold">Pindah Kelas</summary>
								<div
									class="border-base-100 flex max-h-[30vh] flex-col overflow-y-auto border-t-3 p-1"
								>
									{#each daftarKelas as kelas (kelas.id)}
										{@const label = kelas.fase ? `${kelas.nama} - ${kelas.fase}` : kelas.nama}
										<a
											class="btn btn-ghost btn-sm justify-start text-left shadow-none"
											href={buildKelasHref(kelas.id)}
											onclick={handleKelasClick}
											class:active={kelasAktif?.id === kelas.id}
										>
											{label}
										</a>
									{/each}
								</div>
							</details>
						{:else}
							<p class="text-base-content/70 mt-6 text-sm">
								Belum ada data kelas yang dapat dipilih.
							</p>
						{/if}

						{#if daftarAsrama.length}
							<details class="bg-base-200 collapse-plus collapse mt-1 rounded-none">
								<summary class="collapse-title font-semibold">Pindah Asrama</summary>
								<div class="flex max-h-[30vh] flex-col overflow-y-auto p-1">
									{#each daftarAsrama as kamar (kamar.id)}
										<a
											class="btn btn-ghost btn-sm h-auto min-h-9 justify-start whitespace-normal py-2 text-left"
											class:btn-active={asramaAktif?.id === kamar.id}
											href={dormViewHref(page.url.pathname, page.url.search, kamar.id)}
											>{kamar.asrama === kamar.nama
												? kamar.nama
												: `${kamar.asrama} / ${kamar.nama}`}</a
										>
									{/each}
								</div>
							</details>
						{:else if user?.type === 'admin' || user?.type === 'wali_asrama' || user?.type === 'wali_asuh'}
							<a href="/asrama" class="btn btn-ghost btn-sm mt-1 justify-start">Data Asrama</a>
						{/if}
						<li class="mt-1">
							<a class="btn btn-sm rounded-none shadow-none" href="/pengaturan">
								<Icon name="gear" />
								Pengaturan
							</a>
						</li>
						{#if user}{/if}
						<li class="mt-1 flex flex-row">
							<button
								class="btn btn-sm hover:btn-warning flex-1 rounded-tl-none rounded-r-none rounded-bl-lg shadow-none"
								type="button"
								title="Keluar dari aplikasi"
								onclick={logout}
								disabled={loggingOut}
							>
								<Icon name="export" />
								{loggingOut ? 'Keluar…' : 'Keluar'}
							</button>
							<button
								class="btn btn-sm hover:btn-error flex-1 rounded-l-none rounded-tr-none rounded-br-lg shadow-none"
								type="button"
								onclick={stopServer}
								disabled={stoppingServer || !canStopServer}
							>
								<Icon name="power" />
								{stoppingServer ? 'Menghentikan server…' : 'Stop Server'}
							</button>
						</li>
					</ul>
				</div>
			</li>
		</ul>
	</div>
</div>
