<script lang="ts">
	import Icon from '../icon.svelte';
	import type { RaporCriteria } from '$lib/rapor-params';

	export let kelasNama: string;
	export let tahunAjaran: string;
	export let semester: string;
	export let criteria: RaporCriteria;
	export let defaults: RaporCriteria;
	export let usesSchoolCriteria: boolean;
	export let canEdit: boolean;
	let localCukup = criteria.kritCukup;
	let localBaik = criteria.kritBaik;
	let reset = false;
</script>

<form id="rapor-criteria-form" class="space-y-4" on:submit|preventDefault>
	<p class="text-sm">
		<strong>Kelas {kelasNama}</strong> · Semester {semester} · {tahunAjaran}
	</p>
	<input type="hidden" name="reset" value={reset ? '1' : '0'} />
	<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
		<fieldset class="fieldset">
			<legend class="fieldset-legend">Batas atas Perlu Bimbingan</legend>
			<div class="form-control mt-2">
				<input
					id="krit-perlu"
					class="input input-bordered w-full"
					disabled
					value="< KKM"
					aria-label="Perlu Bimbingan"
				/>
				<p class="text-base-content/60 mt-1 text-xs">
					Nilai kurang dari KKM dianggap perlu bimbingan.
				</p>
			</div>
		</fieldset>

		<fieldset class="fieldset">
			<legend class="fieldset-legend">Batas atas Cukup</legend>
			<div class="form-control mt-2">
				<input
					name="cukup"
					type="number"
					class="input input-bordered dark:bg-base-200 w-full dark:border-none"
					bind:value={localCukup}
					min="0"
					max="100"
					required
					readonly={!canEdit}
					on:input={() => (reset = false)}
					aria-label="Batas atas nilai cukup"
				/>
				<p class="text-base-content/60 mt-1 text-xs">KKM ≤ nilai ≤ nilai ini dianggap 'Cukup'.</p>
			</div>
		</fieldset>

		<fieldset class="fieldset">
			<legend class="fieldset-legend">Batas atas Baik</legend>
			<div class="form-control mt-2">
				<input
					name="baik"
					type="number"
					class="input input-bordered dark:bg-base-200 w-full dark:border-none"
					bind:value={localBaik}
					min="0"
					max="100"
					required
					readonly={!canEdit}
					on:input={() => (reset = false)}
					aria-label="Batas atas nilai baik"
				/>
				<p class="text-base-content/60 mt-1 text-xs">
					(nilai di atas batas Cukup hingga nilai ini dianggap 'Baik').
				</p>
			</div>
		</fieldset>

		<fieldset class="fieldset">
			<legend class="fieldset-legend">Batas atas Sangat Baik</legend>
			<div class="form-control mt-2">
				<input
					id="krit-sangat"
					class="input input-bordered w-full"
					disabled
					value={`≥ ${Number(localBaik || 0) + 1}`}
					aria-label="Sangat Baik"
				/>
				<p class="text-base-content/60 mt-1 text-xs">
					Diambil otomatis sebagai nilai di atas batas 'Baik'.
				</p>
			</div>
		</fieldset>
	</div>

	{#if canEdit}
		<button
			type="button"
			class="btn btn-sm btn-outline"
			on:click={() => {
				localCukup = defaults.kritCukup;
				localBaik = defaults.kritBaik;
				reset = true;
			}}
		>
			Gunakan batas sekolah
		</button>
		<p class="text-base-content/70 text-sm">
			Batas Cukup minimal sama dengan KKM tertinggi di kelas ini. Batas Baik harus lebih tinggi.
		</p>
	{/if}
	<div class="alert alert-info">
		<Icon name="info" class="text-xl" />
		<span>
			{#if reset}
				Klik Simpan untuk memakai batas sekolah.
			{:else if usesSchoolCriteria}
				Kelas ini memakai batas sekolah.
			{:else}
				Kelas ini memiliki batas penilaian sendiri untuk semester terpilih.
			{/if}</span
		>
	</div>
</form>
