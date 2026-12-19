<script lang="ts">
	import { onDestroy } from 'svelte';
	import { detections } from '$lib/api';
	import { auth, toasts } from '$lib/stores';

	export let selected: Set<string>;
	export let selectLabel = 'Select all filtered';
	export let total: number;
	export let busy = false;
	export let disabled = false;
	export let getAll: () => Promise<string[]>;
	export let requireAuth: () => Promise<boolean>;
	export let onDeleted: (removed: Set<string>) => void;

	let progress = '';
	let disposed = false;
	onDestroy(() => { disposed = true; });

	async function selectAll() {
		busy = true;
		progress = 'Selecting…';
		try {
			const names = new Set(await getAll());
			if (disposed) return;
			if (names.size !== total) throw new Error('Recording list changed');
			selected = names;
		} catch {
			toasts.show('Could not select all recordings. Refresh and try again.', 'error');
		} finally {
			if (!disposed) busy = false;
		}
	}

	async function deleteSelected() {
		if (!(await requireAuth())) return;
		const names = [...selected];
		if (!names.length || !confirm(`Permanently delete ${names.length} selected ${names.length === 1 ? 'recording and its detection' : 'recordings and their detections'}? This cannot be undone.`)) return;

		busy = true;
		const removed = new Set<string>();
		try {
			// Serialize writes to avoid competing SQLite transactions on the station.
			for (const [index, name] of names.entries()) {
				progress = `Deleting ${index + 1} of ${names.length}…`;
				try {
					await detections.delete(name, auth.getCredentials());
					removed.add(name);
				} catch (error: any) {
					if (error?.status === 401) {
						auth.logout();
						if (!disposed) await requireAuth();
						break;
					}
					if (!error?.status) break;
				}
			}
			if (disposed) return;
			selected = new Set(names.filter(name => !removed.has(name)));
			if (removed.size) onDeleted(removed);
			if (selected.size) {
				toasts.show(`Deleted ${removed.size} of ${names.length}. ${selected.size} remain selected.`, 'error');
			} else {
				toasts.show(`Deleted ${removed.size} recording${removed.size === 1 ? '' : 's'}`, 'success');
			}
		} finally {
			if (!disposed) busy = false;
		}
	}
</script>

<div class="card mb-4 flex flex-wrap items-center gap-3 p-3 text-sm">
	<button class="btn-secondary btn-sm" disabled={disabled || busy || selected.size === total} on:click={selectAll}>
		{selectLabel} ({total})
	</button>
	<span role="status">{busy ? progress : `${selected.size} selected`}</span>
	{#if selected.size}
		<button class="btn-ghost btn-sm" disabled={busy} on:click={() => selected = new Set()}>Clear selection</button>
	{/if}
	<button class="btn-sm ml-auto rounded-lg bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-50"
		disabled={disabled || busy || !selected.size} on:click={deleteSelected}>Delete selected</button>
</div>
