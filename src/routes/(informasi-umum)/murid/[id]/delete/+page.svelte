<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { untrack } from 'svelte';
	import FormEnhance from '$lib/components/form-enhance.svelte';
	import StudentPassiveFields from '$lib/components/murid/student-passive-fields.svelte';
	import Icon from '$lib/components/icon.svelte';
	import { toast } from '$lib/components/toast.svelte';
	import type { PassiveStatus } from '$lib/student-status';

	let { data } = $props();
	let reason = $state<PassiveStatus | ''>(
		untrack(() =>
			data.canChangeDormPlacement && (data.fromDorm || !data.canChangeSchoolStatus)
				? 'pindah_asrama'
				: ''
		)
	);

	const handleDeleteSuccess = async ({ data: payload }: { data?: Record<string, unknown> }) => {
		await invalidate('app:murid');
		history.back();
		const message = typeof payload?.message === 'string' ? payload.message : 'Murid menjadi pasif';
		toast({ message, type: 'success', persist: true });
	};
</script>

<FormEnhance action="?/delete" onsuccess={handleDeleteSuccess} showToast={false}>
	{#snippet children({ submitting })}
		<h3 class="mb-4 text-xl font-bold">Jadikan murid pasif?</h3>
		<p class="mb-3 text-sm opacity-70">Pilih alasan untuk mengubah penempatan atau status murid.</p>
		<p>NIS: {data.murid.nis}</p>
		<p>NISN: {data.murid.nisn}</p>
		<p>Nama: <b>{data.murid.nama}</b></p>

		<StudentPassiveFields
			bind:reason
			canChangeSchoolStatus={data.canChangeSchoolStatus}
			canChangeDormPlacement={data.canChangeDormPlacement}
		/>
		<div class="mt-4 flex justify-end gap-2">
			<button class="btn btn-soft shadow-none" type="button" onclick={() => history.back()}>
				<Icon name="close" />
				Batal
			</button>

			<button class="btn btn-error btn-soft shadow-none" disabled={submitting || !reason}>
				{#if submitting}
					<div class="loading loading-spinner"></div>
				{:else}
					<Icon name="del" />
				{/if}
				{reason === 'pindah_asrama' ? 'Akhiri penempatan asrama' : 'Jadikan pasif'}
			</button>
		</div>
	{/snippet}
</FormEnhance>
