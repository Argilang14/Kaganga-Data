<script lang="ts">
	import Icon from '$lib/components/icon.svelte';
	import { showModal } from '$lib/components/global-modal.svelte';
	import { toast } from '$lib/components/toast.svelte';
	import type { RaporCriteria } from '$lib/rapor-params';
	import AturKriteriaModal from './AturKriteriaModal.svelte';

	let {
		kelasId,
		onSaved
	}: {
		kelasId: number | string | null;
		onSaved?: () => void;
	} = $props();
	let loading = $state(false);

	async function openCriteria() {
		if (!kelasId) return;
		const url = `/api/sekolah/rapor-kriteria?kelas_id=${encodeURIComponent(kelasId)}`;
		loading = true;
		try {
			const response = await fetch(url, { headers: { Accept: 'application/json' } });
			const data = (await response.json()) as {
				message?: string;
				kelasNama: string;
				tahunAjaran: string;
				semester: string;
				canEdit: boolean;
				criteria: RaporCriteria;
				defaults: RaporCriteria;
				usesSchoolCriteria: boolean;
			};
			if (!response.ok) throw new Error(data.message || 'Kriteria kelas gagal dimuat.');

			showModal({
				title: 'Atur Kriteria Penilaian Intrakurikuler',
				body: AturKriteriaModal,
				bodyProps: data,
				dismissible: true,
				onNegative: { label: data.canEdit ? 'Batal' : 'Tutup' },
				onPositive: data.canEdit
					? {
							label: 'Simpan',
							action: async ({ close }) => {
								const form = document.querySelector<HTMLFormElement>('#rapor-criteria-form');
								if (!form || !form.reportValidity()) return;
								const values = new FormData(form);
								try {
									const result = await fetch(url, {
										method: 'PUT',
										headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
										body: JSON.stringify({
											cukup: Number(values.get('cukup')),
											baik: Number(values.get('baik')),
											reset: values.get('reset') === '1'
										})
									});
									const payload = await result.json();
									if (!result.ok)
										throw new Error(payload.message || 'Kriteria kelas gagal disimpan.');
									close();
									onSaved?.();
									toast(payload.message, 'success');
								} catch (error) {
									toast(
										error instanceof Error ? error.message : 'Kriteria kelas gagal disimpan.',
										'error'
									);
								}
							}
						}
					: undefined
			});
		} catch (error) {
			toast(error instanceof Error ? error.message : 'Kriteria kelas gagal dimuat.', 'error');
		} finally {
			loading = false;
		}
	}
</script>

<button
	type="button"
	class="btn btn-sm btn-soft shadow-none"
	title={kelasId ? 'Atur Kriteria' : 'Pilih kelas di pojok kanan atas'}
	disabled={!kelasId || loading}
	onclick={openCriteria}
>
	<Icon name="gear" />
	Kriteria
</button>
