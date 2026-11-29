<script lang="ts">
	import StudentRegistry from '$lib/components/murid/student-registry.svelte';
	import StudentArchive from '$lib/components/murid/student-archive.svelte';
	let { data, form } = $props();
</script>

{#if data.archive}
	<StudentArchive data={data.archive} {form} />
{:else if data.registry}
	<StudentRegistry data={{ registry: data.registry, meta: data.meta }} />
{/if}
