<script lang="ts">
	import {
		isClassPlacementWait,
		passiveStatusLabels,
		type PassiveStatus
	} from '$lib/student-status';
	import { dormToday } from '$lib/dormitory';
	let {
		formId,
		canChangeSchoolStatus = true,
		canChangeDormPlacement = false,
		reason = $bindable('')
	}: {
		formId?: string;
		canChangeSchoolStatus?: boolean;
		canChangeDormPlacement?: boolean;
		reason?: PassiveStatus | '';
	} = $props();
</script>

<div class="mt-4 space-y-3">
	<label class="fieldset">
		<span class="fieldset-legend">Alasan menjadi pasif</span>
		<select class="select w-full" name="reason" form={formId} bind:value={reason} required>
			<option value="">Pilih alasan</option>
			{#each Object.entries(passiveStatusLabels) as [value, label] (value)}
				{#if value === 'pindah_asrama' ? canChangeDormPlacement : canChangeSchoolStatus}
					<option {value}>{label}</option>
				{/if}
			{/each}
		</select>
	</label>
	<label class="fieldset">
		<span class="fieldset-legend">Tanggal perubahan</span>
		<input
			class="input w-full"
			type="date"
			name="tanggal"
			form={formId}
			value={dormToday()}
			max={dormToday()}
			required
		/>
	</label>
	<label class="fieldset">
		<span class="fieldset-legend">Catatan (opsional)</span>
		<textarea
			class="textarea w-full"
			name="catatan"
			form={formId}
			maxlength="500"
			rows="2"
			placeholder={reason === 'pindah_asrama'
				? 'Contoh: menunggu kamar baru'
				: 'Contoh: pindah dari kelas bawah ke kelas 1.1'}></textarea>
	</label>
	<p class="text-sm text-base-content/70">
		{#if reason === 'pindah_asrama'}
			Penempatan asrama saat ini diakhiri. Murid tetap tercatat di kelasnya.
		{:else if reason && isClassPlacementWait(reason)}
			Kelas saat ini dikosongkan. Penempatan asrama tetap berlaku.
		{:else if reason}
			Kelas dan asrama saat ini dikosongkan.
		{/if}
		Riwayat penempatan, nilai, presensi, foto, dan QR tetap tersimpan.
	</p>
</div>
