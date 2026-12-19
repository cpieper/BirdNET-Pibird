<script lang="ts">
	import { page } from '$app/stores';
	import { detections, integrations, species as speciesApi, type Detection, type SpeciesExternalLinks, type SpeciesStats } from '$lib/api';
	import { Modal, DetectionCard, ExternalLinks, SpeciesImage } from '$lib/components';
	import RecordingSelection from '$lib/components/RecordingSelection.svelte';
	import RecordingCheckbox from '$lib/components/RecordingCheckbox.svelte';
	import { collectRecordingNames } from '$lib/recordingSelection';
	import { verifyPasswordLogin } from '$lib/auth';
	import { auth, toasts } from '$lib/stores';
	import { speciesReviewHref } from '$lib/reviewNavigation.js';

	$: sciName = decodeURIComponent($page.params.sciName ?? '');

	let stats: SpeciesStats | null = null;
	let detectionsList: Detection[] = [];
	let chartData: { date: string; count: number }[] = [];
	let speciesLinks: SpeciesExternalLinks | null = null;
	let loading = true;

	const pageSize = 12;
	let selected = new Set<string>();
	let busy = false;
	let loadingMore = false;
	let total = 0;
	let showLoginModal = false;
	let passwordInput = '';
	let requestId = 0;
	let emptied = false;

	async function requireAuth(): Promise<boolean> {
		if ($auth.isAuthenticated) return true;
		showLoginModal = true;
		return false;
	}

	async function handleLogin() {
		const result = await verifyPasswordLogin(passwordInput);
		if (!result.ok) {
			toasts.show(result.message || 'Failed to authenticate', 'error');
			return;
		}

		passwordInput = '';
		showLoginModal = false;
		toasts.show('Authenticated', 'success');
	}

	async function loadData(limit = pageSize) {
		const id = ++requestId;
		loading = true;
		try {
			const [statsData, result, chartResult] = await Promise.all([
				speciesApi.stats(sciName),
				detections.list({ species: sciName, limit }),
				speciesApi.chartData(sciName, 30),
			]);
			if (id !== requestId) return;
			stats = statsData;
			total = result.total;
			detectionsList = result.detections;
			chartData = chartResult.data;
			const links = await integrations.speciesLinks(sciName, statsData.com_name).catch(() => null);
			if (id === requestId) speciesLinks = links;
		} catch {
			if (id === requestId) toasts.show('Failed to load species data', 'error');
		} finally {
			if (id === requestId) loading = false;
		}
	}

	async function loadMore() {
		const id = requestId;
		loadingMore = true;
		try {
			const result = await detections.list({ species: sciName, limit: pageSize, offset: detectionsList.length });
			if (id !== requestId) return;
			const seen = new Set(detectionsList.map(item => item.File_Name));
			detectionsList = [...detectionsList, ...result.detections.filter(item => !seen.has(item.File_Name))];
			total = result.total;
		} catch {
			if (id === requestId) toasts.show('Failed to load more recordings', 'error');
		} finally {
			if (id === requestId) loadingMore = false;
		}
	}

	function onDeleted(removed: Set<string>) {
		detectionsList = detectionsList.filter(item => !removed.has(item.File_Name));
		total -= removed.size;
		if (!total) {
			emptied = true;
			stats = null;
			return;
		}
		void loadData(Math.min(500, Math.max(pageSize, detectionsList.length)));
	}

	function formatConfidence(confidence: number): string {
		return `${(confidence * 100).toFixed(0)}%`;
	}

	$: if (sciName) {
		selected = new Set();
		stats = null;
		emptied = false;
		loadingMore = false;
		busy = false;
		showLoginModal = false;
		passwordInput = '';
		void loadData();
	}
</script>

<svelte:head>
	<title>{stats?.com_name || sciName} - BirdNET-Pi</title>
</svelte:head>

<div class="container mx-auto px-4 py-6">
	<!-- Back link -->
	<a href="/species" class="text-primary-600 dark:text-primary-400 hover:underline text-sm mb-4 inline-block">
		← Back to species
	</a>

	{#if loading}
		<div class="flex items-center justify-center py-12">
			<div class="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin"></div>
		</div>
	{:else if stats}
		<!-- Header -->
		<div class="card p-6 mb-6">
			<div class="flex flex-col md:flex-row gap-6">
				<SpeciesImage sciName={sciName} size="lg" />
				<div class="flex-1">
					<h1 class="text-3xl font-bold text-gray-900 dark:text-gray-100">
						{stats.com_name}
					</h1>
					<p class="text-lg text-gray-500 dark:text-gray-400 italic">
						{stats.sci_name}
					</p>
					<ExternalLinks links={speciesLinks} compact={false} />

					<div class="mt-4 grid grid-cols-2 md:grid-cols-4 gap-4">
						<div>
							<p class="text-2xl font-bold text-gray-900 dark:text-gray-100">{stats.total_detections}</p>
							<p class="text-sm text-gray-500 dark:text-gray-400">Detections</p>
						</div>
						<div>
							<p class="text-2xl font-bold text-gray-900 dark:text-gray-100">{stats.days_detected}</p>
							<p class="text-sm text-gray-500 dark:text-gray-400">Days</p>
						</div>
						<div>
							<p class="text-2xl font-bold text-gray-900 dark:text-gray-100">{formatConfidence(stats.max_confidence)}</p>
							<p class="text-sm text-gray-500 dark:text-gray-400">Max Confidence</p>
						</div>
						<div>
							<p class="text-2xl font-bold text-gray-900 dark:text-gray-100">{formatConfidence(stats.avg_confidence)}</p>
							<p class="text-sm text-gray-500 dark:text-gray-400">Avg Confidence</p>
						</div>
					</div>

					<div class="mt-4 text-sm text-gray-600 dark:text-gray-400">
						<p>First seen: {stats.first_detection}</p>
						<p>Last seen: {stats.last_detection}</p>
					</div>
					<div class="mt-4">
						<a
							href={speciesReviewHref(stats.sci_name, '')}
							class="btn-secondary btn-sm"
						>
							Open Review for this species
						</a>
					</div>
				</div>
			</div>
		</div>

		<!-- Activity chart (simple bar representation) -->
		{#if chartData.length > 0}
			<div class="card p-6 mb-6">
				<h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
					Last 30 Days Activity
				</h2>
				<div class="flex items-end gap-1 h-24">
					{#each chartData as day}
						{@const maxCount = Math.max(...chartData.map(d => d.count))}
						{@const height = maxCount > 0 ? (day.count / maxCount) * 100 : 0}
						<div
							class="flex-1 bg-primary-500 rounded-t transition-all hover:bg-primary-600"
							style="height: {height}%"
							title="{day.date}: {day.count} detections"></div>
					{/each}
				</div>
				<div class="flex justify-between mt-2 text-xs text-gray-500 dark:text-gray-400">
					<span>{chartData[0]?.date}</span>
					<span>{chartData[chartData.length - 1]?.date}</span>
				</div>
			</div>
		{/if}

		<!-- Recent detections -->
		<div class="mb-6">
			<h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
				Recent Detections
			</h2>
			{#if detectionsList.length === 0}
				<div class="card p-8 text-center">
					<p class="text-gray-600 dark:text-gray-400">No detections found</p>
				</div>
			{:else}
				<p class="mb-3 text-sm text-gray-600 dark:text-gray-400">
					Showing {detectionsList.length} of {total} recordings for {stats.com_name} across all dates.
				</p>
				<RecordingSelection bind:selected bind:busy {total} {requireAuth} {onDeleted}
					selectLabel="Select all recordings (all dates)" disabled={loadingMore}
					getAll={() => collectRecordingNames(detectionsList, total, { species: sciName })} />
				<div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3" inert={busy}>
					{#each detectionsList as detection (detection.File_Name)}
						<div class="min-w-0 space-y-2">
							<RecordingCheckbox bind:selected name={detection.File_Name} />
							<DetectionCard {detection} showImage={false} {speciesLinks} />
						</div>
					{/each}
				</div>
				{#if detectionsList.length < total}
					<div class="mt-6 text-center">
						<button class="btn-secondary" disabled={busy || loadingMore} on:click={loadMore}>
							{loadingMore ? 'Loading…' : 'Load more'}
						</button>
					</div>
				{/if}
			{/if}
		</div>
	{:else}
		<div class="card p-8 text-center">
			<p class="text-gray-600 dark:text-gray-400">{emptied ? 'No recordings remain for this species' : 'Species not found'}</p>
		</div>
	{/if}
</div>

<Modal bind:open={showLoginModal} title="Authentication Required">
	<form on:submit|preventDefault={handleLogin} class="space-y-4">
		<div>
			<label for="speciesPassword" class="label">Password</label>
			<input id="speciesPassword" type="password" bind:value={passwordInput} class="input" placeholder="Enter password" />
		</div>
		<div class="flex justify-end gap-2">
			<button type="button" on:click={() => (showLoginModal = false)} class="btn-secondary">Cancel</button>
			<button type="submit" class="btn-primary">Log in</button>
		</div>
	</form>
</Modal>
