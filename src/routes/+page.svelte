<script lang="ts">
	import '$lib/components/dashboard/dashboard.css';
	import SekolahOverviewCard from '$lib/components/dashboard/sekolah-overview-card.svelte';
	import RombelMuridStats from '$lib/components/dashboard/rombel-murid-stats.svelte';
	import MapelEkstrakurikulerStats from '$lib/components/dashboard/mapel-ekstrakurikuler-stats.svelte';
	import ProgressCard from '$lib/components/dashboard/progress-card.svelte';
	import QuickActionsCard from '$lib/components/dashboard/quick-actions-card.svelte';
	import DailySummary from '$lib/components/dashboard/daily-summary.svelte';
	import MissingDataCard from '$lib/components/dashboard/missing-data-card.svelte';
	import DashboardFilters from '$lib/components/dashboard/dashboard-filters.svelte';
	import LeadershipOverview from '$lib/components/dashboard/leadership-overview.svelte';
	import Achievements from '$lib/components/dashboard/achievements.svelte';
	import ClassAttendanceSummary from '$lib/components/dashboard/class-attendance-summary.svelte';
	import Icon from '$lib/components/icon.svelte';
	import WelcomeBanner from '$lib/components/dashboard/welcome-banner.svelte';
	import AttendanceTrend from '$lib/components/dashboard/attendance-trend.svelte';
	import TodayAgenda from '$lib/components/dashboard/today-agenda.svelte';
	import { computeNextEventMessage } from '$lib/utils/next-event-message';
	import BellStatus from '$lib/components/jadwal-bell/bell-status.svelte';

	let { data } = $props();
	const sekolah = $derived((data.sekolah ?? null) as Sekolah | null);
	const statistikDashboard = $derived(
		data.statistikDashboard ?? {
			rombel: { total: 0, perFase: [] },
			murid: { total: 0 },
			pegawai: { total: 0 },
			mapel: { total: 0, wajib: 0, mulok: 0, kokurikuler: 0, lainnya: 0 },
			ekstrakurikuler: { total: 0 },
			keasramaan: { total: 0 },
			progress: {
				akademik: { percentage: 0, completed: 0, total: 0 },
				ekstrakurikuler: { percentage: 0, completed: 0, total: 0 },
				kokurikuler: { percentage: 0, completed: 0, total: 0 },
				keasramaan: { percentage: 0, completed: 0, total: 0 }
			}
		}
	);
	const mapelStats = $derived(
		statistikDashboard.mapel ?? { total: 0, wajib: 0, mulok: 0, kokurikuler: 0, lainnya: 0 }
	);
	const progressStats = $derived(
		statistikDashboard.progress ?? {
			akademik: { percentage: 0, completed: 0, total: 0 },
			ekstrakurikuler: { percentage: 0, completed: 0, total: 0 },
			kokurikuler: { percentage: 0, completed: 0, total: 0 },
			keasramaan: { percentage: 0, completed: 0, total: 0 }
		}
	);
	const ekstrakurikulerStats = $derived(statistikDashboard.ekstrakurikuler ?? { total: 0 });
	const keasramaanStats = $derived(statistikDashboard.keasramaan ?? { total: 0 });
	const pengawasanScope = $derived.by(() => {
		const scope = data.dailyDashboard?.leadership;
		if (!scope) return data.dailyDashboard?.scope;
		if (scope.filters.classId)
			return `Kelas ${scope.classes.find((kelas) => kelas.id === scope.filters.classId)?.nama ?? '-'}`;
		const levels: Record<string, string> = {
			sd: 'SD',
			smp: 'SMP',
			sma: 'SMA',
			unknown: 'Jenjang belum ditentukan'
		};
		return scope.filters.level === 'semua'
			? 'Semua kelas yang diizinkan'
			: levels[scope.filters.level];
	});
	const bellActive = $derived(data.bellActive ?? false);
	const hariSekolah = $derived((data.hariSekolah as number) ?? 6);
	const liburNasional = $derived((data.liburNasional as string[]) ?? []);
	const liburSemester = $derived(
		(data.liburSemester as Array<{ start: string; end: string }>) ?? []
	);

	const bellSettings = $derived(
		(data.bellSettings as {
			jamMulai: string;
			jamPelajaranMenit: number;
			durasiIstirahat: number;
			durasiUpacara: number;
		} | null) ?? null
	);
	const kegiatanCustom = $derived(
		(data.kegiatanCustom as Array<{ kode: string; nama: string; durasi: number | null }>) ?? []
	);
	const jadwalPelajaran = $derived(
		(data.jadwalPelajaran as Array<{
			hari: string;
			jamKe: number;
			kelasId: number;
			kodeKegiatan: string;
		}>) ?? []
	);
	const daftarKodeMapel = $derived((data.daftarKodeMapel as string[]) ?? []);
	const daftarKelas = $derived((data.daftarKelas as Array<{ id: number; nama: string }>) ?? []);

	const hariList = $derived(
		hariSekolah === 5
			? ['senin', 'selasa', 'rabu', 'kamis', 'jumat']
			: ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu']
	);

	const hariNamaList = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

	const hariIndexMap: Record<number, string> = {
		1: 'senin',
		2: 'selasa',
		3: 'rabu',
		4: 'kamis',
		5: 'jumat',
		6: 'sabtu'
	};

	function toDateStr(date: Date): string {
		const y = date.getFullYear();
		const m = String(date.getMonth() + 1).padStart(2, '0');
		const d = String(date.getDate()).padStart(2, '0');
		return `${y}-${m}-${d}`;
	}

	function isHoliday(date: Date): boolean {
		const dayOfWeek = date.getDay();
		if (hariSekolah === 5 && (dayOfWeek === 0 || dayOfWeek === 6)) return true;
		if (hariSekolah === 6 && dayOfWeek === 0) return true;
		const dateStr = toDateStr(date);
		if (liburNasional.includes(dateStr)) return true;
		for (const range of liburSemester) {
			if (dateStr >= range.start && dateStr <= range.end) return true;
		}
		return false;
	}

	function timeToMinutes(t: string): number {
		const [h, m] = t.split(':').map(Number);
		return h * 60 + m;
	}

	function minutesToTime(m: number): string {
		const h = Math.floor(m / 60);
		const min = m % 60;
		return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
	}

	function getDurasiKode(kode: string, defaultDur: number): number {
		if (kode === 'UPB') return bellSettings?.durasiUpacara ?? 70;
		if (kode === 'IST') return bellSettings?.durasiIstirahat ?? 30;
		const custom = kegiatanCustom.find((k) => k.kode === kode);
		if (custom?.durasi != null) return custom.durasi;
		return defaultDur;
	}

	const kelasTerurut = $derived(
		[...daftarKelas].sort((a, b) => {
			const aNum = parseInt(a.nama.replace(/\D/g, '')) || 0;
			const bNum = parseInt(b.nama.replace(/\D/g, '')) || 0;
			return aNum - bNum;
		})
	);

	const jadwalMatrix = $derived.by(() => {
		const matrix: Record<string, Record<number, Record<number, string>>> = {};
		for (const entry of jadwalPelajaran) {
			if (!matrix[entry.hari]) matrix[entry.hari] = {};
			if (!matrix[entry.hari][entry.jamKe]) matrix[entry.hari][entry.jamKe] = {};
			matrix[entry.hari][entry.jamKe][entry.kelasId] = entry.kodeKegiatan;
		}
		return matrix;
	});

	function isAllSame(hari: string, jamKe: number): string | null {
		const codes = kelasTerurut.map((k) => jadwalMatrix[hari]?.[jamKe]?.[k.id] ?? '');
		const unique = [...new Set(codes.filter(Boolean))];
		if (unique.length === 1) return unique[0];
		return null;
	}

	function isFirstSubjectPeriod(hari: string, jamKe: number): boolean {
		for (let j = 1; j < jamKe; j++) {
			const codes = kelasTerurut.map((k) => jadwalMatrix[hari]?.[j]?.[k.id] ?? '');
			for (const c of codes) {
				if (c && daftarKodeMapel.includes(c)) return false;
			}
		}
		return true;
	}

	function computeWaktu(hari: string, jamKe: number): { start: string; end: string } | null {
		const jamMulai = bellSettings?.jamMulai ?? '07:00';
		const jamPelajaranMenit = bellSettings?.jamPelajaranMenit ?? 35;
		const jamMulaiMinutes = timeToMinutes(jamMulai);
		const daySchedule = jadwalMatrix[hari] ?? {};

		let currentMinutes = jamMulaiMinutes;
		for (let prevJamKe = 1; prevJamKe < jamKe; prevJamKe++) {
			const prevCodes = kelasTerurut.map((k) => daySchedule[prevJamKe]?.[k.id] ?? '');
			const uniquePrev = [...new Set(prevCodes.filter(Boolean))];
			let dur = jamPelajaranMenit;
			if (uniquePrev.length === 1) {
				dur = getDurasiKode(uniquePrev[0], dur);
			}
			currentMinutes += dur;
		}

		const codes = kelasTerurut.map((k) => daySchedule[jamKe]?.[k.id] ?? '');
		const unique = [...new Set(codes.filter(Boolean))];
		let dur = jamPelajaranMenit;
		if (unique.length === 1) {
			dur = getDurasiKode(unique[0], dur);
		}

		return { start: minutesToTime(currentMinutes), end: minutesToTime(currentMinutes + dur) };
	}

	const maxJam = $derived.by(() => {
		let max = 0;
		for (const hari of hariList) {
			const daySchedule = jadwalMatrix[hari];
			if (daySchedule) {
				const periods = Object.keys(daySchedule).map(Number);
				if (periods.length > 0) {
					max = Math.max(max, ...periods);
				}
			}
		}
		return max;
	});

	let _now = $state(new Date());
	$effect(() => {
		const id = setInterval(() => (_now = new Date()), 60_000);
		return () => clearInterval(id);
	});

	const nextEventMessage = $derived.by(() => {
		return computeNextEventMessage({
			now: _now,
			bellActive,
			isHoliday,
			hariList,
			getTodayHari: (dayIdx) => hariIndexMap[dayIdx],
			maxJam,
			getFirstKode: (hari, jamKe) => {
				let kode = isAllSame(hari, jamKe);
				if (!kode) {
					const daySchedule = jadwalMatrix[hari]?.[jamKe];
					if (daySchedule) {
						for (const kelas of kelasTerurut) {
							const c = daySchedule[kelas.id];
							if (c) return c;
						}
					}
				}
				return kode;
			},
			computeWaktu,
			daftarKodeMapel,
			isFirstSubjectPeriod,
			kegiatanCustom
		});
	});

	const hariIni = $derived.by(() => {
		const status = isHoliday(_now) ? 'Libur' : 'Hari Belajar';
		const hariNama = hariNamaList[_now.getDay()];
		const tgl = _now.toLocaleDateString('id-ID', {
			day: 'numeric',
			month: 'long',
			year: 'numeric'
		});
		return `${hariNama}, ${tgl} - ${status}`;
	});
</script>

<div class="dashboard-shell mx-auto w-full min-w-0 max-w-[112rem] space-y-3">
	<WelcomeBanner {sekolah} dateLabel={hariIni} scope={data.dailyDashboard?.scope} />
	<BellStatus {bellActive} {hariIni} {nextEventMessage} class="alert alert-info alert-soft" />
	<div class="dashboard-statistics" aria-label="Ringkasan sekolah dan kelas aktif">
		<SekolahOverviewCard {sekolah} />
		<RombelMuridStats
			rombel={statistikDashboard.rombel}
			murid={statistikDashboard.murid}
			pegawai={statistikDashboard.pegawai}
		/>
		<section
			class="dashboard-stat dashboard-stat--blue dashboard-active-class"
			aria-label="Kelas aktif"
		>
			<div class="dashboard-stat-heading">
				<span>Kelas Aktif</span><Icon name="school" class="size-4" />
			</div>
			<p class="dashboard-class-name">{data.kelasAktif?.nama ?? 'Belum dipilih'}</p>
			{#if data.kelasAktif?.waliKelas?.nama}<p class="dashboard-stat-caption">Wali kelas</p>
				<p class="dashboard-class-teacher">{data.kelasAktif.waliKelas.nama}</p>{:else}<p
					class="dashboard-stat-caption"
				>
					Wali kelas belum tersedia
				</p>{/if}
		</section>
	</div>
	<MapelEkstrakurikulerStats
		mapel={mapelStats}
		ekstrakurikuler={ekstrakurikulerStats}
		keasramaan={keasramaanStats}
	/>
	{#if data.dailyDashboard?.leadership}<DashboardFilters
			scope={data.dailyDashboard.leadership}
		/>{/if}
	{#if data.dailyDashboard}
		<DailySummary summary={data.dailyDashboard}>
			{#snippet leading(current)}
				{#if current.students}<AttendanceTrend summary={current} />{/if}
			{/snippet}
			{#snippet children(current)}
				{#if current.leadership}<ClassAttendanceSummary scope={current.leadership} />{/if}
			{/snippet}
			{#snippet sidebar(current)}
				<QuickActionsCard />
				<TodayAgenda summary={current} />
				{#if data.achievements}<Achievements summary={data.achievements} />{/if}
				<MissingDataCard summary={current} />
			{/snippet}
		</DailySummary>
	{/if}
	{#if !data.dailyDashboard}<QuickActionsCard />{/if}
	<div
		class="dashboard-bottom-grid"
		class:dashboard-bottom-grid--paired={!!data.leadershipOverview}
	>
		{#if data.leadershipOverview}<LeadershipOverview
				summary={data.leadershipOverview}
				scopeLabel={pengawasanScope}
			/>{/if}
		<ProgressCard progress={progressStats} kelasNama={data.kelasAktif?.nama} />
	</div>
</div>
