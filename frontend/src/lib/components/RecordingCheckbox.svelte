<script lang="ts">
	export let selected: Set<string>;
	export let name: string;

	function toggle() {
		const next = new Set(selected);
		if (next.has(name)) next.delete(name);
		else next.add(name);
		selected = next;
	}
</script>

<label class="inline-flex cursor-pointer items-center gap-2 px-2 py-1 text-sm font-medium">
	<input type="checkbox" class="h-4 w-4" aria-label={`Select ${name}`} checked={selected.has(name)} on:change={toggle} />
	Select
</label>
