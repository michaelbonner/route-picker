<script lang="ts">
	import { formatClock, formatDuration } from '#lib/stats.js';
	import { tripTimers } from '#lib/trip-timer.svelte.js';
	import { DEFAULT_STOP_RADIUS_METERS, type Point } from '#lib/geo.js';

	interface Props {
		routeId: number;
		routeName: string;
		stopPin: Point | null;
		stopRadius?: number;
		variant?: 'card' | 'drive';
	}

	const {
		routeId,
		routeName,
		stopPin,
		stopRadius = DEFAULT_STOP_RADIUS_METERS,
		variant = 'card'
	}: Props = $props();

	const trip = $derived(tripTimers.get(routeId));
	const isRunning = $derived(trip?.endTime === null);
	const isSaving = $derived(tripTimers.isSaving(routeId));
	const error = $derived(tripTimers.errors[routeId]);
	const locationError = $derived(tripTimers.locationErrors[routeId]);
	const otherRunningTrip = $derived(tripTimers.runningOtherThan(routeId));
	const savedNotice = $derived(
		variant === 'card' && tripTimers.lastSaved?.routeId === routeId ? tripTimers.lastSaved : null
	);

	let confirmingDiscard = $state(false);
	let confirmingConcurrent = $state(false);

	$effect(() => {
		if (!trip || isRunning) confirmingDiscard = false;
	});

	$effect(() => {
		if (trip || !otherRunningTrip) confirmingConcurrent = false;
	});

	const handleStartClick = () => {
		if (otherRunningTrip && !confirmingConcurrent) {
			confirmingConcurrent = true;
			return;
		}
		confirmingConcurrent = false;
		tripTimers.start(routeId, routeName, stopPin, stopRadius);
	};

	const switchFromOtherTrip = () => {
		if (otherRunningTrip) tripTimers.stop(otherRunningTrip.routeId);
		confirmingConcurrent = false;
		tripTimers.start(routeId, routeName, stopPin, stopRadius);
	};

	const startBothTrips = () => {
		confirmingConcurrent = false;
		tripTimers.start(routeId, routeName, stopPin, stopRadius);
	};

	const confirmDiscard = () => {
		confirmingDiscard = false;
		tripTimers.discard(routeId);
	};

	const handleWindowKeydown = (event: KeyboardEvent) => {
		if (event.key !== 'Escape') return;
		if (confirmingDiscard) {
			event.preventDefault();
			confirmingDiscard = false;
		} else if (confirmingConcurrent) {
			event.preventDefault();
			confirmingConcurrent = false;
		}
	};
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if !trip}
	{#if savedNotice}
		<div
			class="mb-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300"
			role="status"
		>
			<span class="font-medium tabular-nums">
				Trip saved · {formatDuration(savedNotice.seconds)}
			</span>
			<button
				type="button"
				class="rounded-md px-2 py-0.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-900/60"
				onclick={() => (tripTimers.lastSaved = null)}
			>
				Dismiss
			</button>
		</div>
	{/if}

	{#if confirmingConcurrent && otherRunningTrip}
		<div
			class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200"
			role="group"
			aria-label="Confirm starting a second timer"
		>
			<p class="font-medium">
				Already timing <span class="font-semibold">{otherRunningTrip.routeName}</span>.
			</p>
			<div class="mt-2.5 flex flex-wrap gap-2">
				<button
					type="button"
					class="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
					onclick={switchFromOtherTrip}
				>
					Stop it &amp; start this
				</button>
				<button
					type="button"
					class="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
					onclick={startBothTrips}
				>
					Time both
				</button>
				<button
					type="button"
					class="rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-amber-100/70 dark:text-slate-300 dark:hover:bg-amber-900/40"
					onclick={() => (confirmingConcurrent = false)}
				>
					Cancel
				</button>
			</div>
		</div>
	{:else if variant === 'drive'}
		<button
			type="button"
			class="flex h-16 w-full items-center justify-center gap-2.5 rounded-xl bg-teal-600 text-lg font-semibold text-white shadow-sm transition hover:bg-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 active:scale-[0.99] dark:bg-teal-700 dark:shadow-none dark:hover:bg-teal-600 dark:focus-visible:outline-teal-400"
			onclick={handleStartClick}
		>
			<svg class="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
				<path
					d="M6.3 2.84A1.5 1.5 0 0 0 4 4.11v11.78a1.5 1.5 0 0 0 2.3 1.27l9.344-5.891a1.5 1.5 0 0 0 0-2.538L6.3 2.841Z"
				/>
			</svg>
			Start trip
		</button>
	{:else}
		<button
			type="button"
			class="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 transition hover:border-teal-600 hover:bg-teal-50/60 hover:text-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 active:scale-[0.99] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-teal-500 dark:hover:bg-teal-950/60 dark:hover:text-teal-200 dark:focus-visible:outline-teal-400"
			onclick={handleStartClick}
		>
			<svg
				class="size-4 text-teal-600 dark:text-teal-400"
				viewBox="0 0 20 20"
				fill="currentColor"
				aria-hidden="true"
			>
				<path
					d="M6.3 2.84A1.5 1.5 0 0 0 4 4.11v11.78a1.5 1.5 0 0 0 2.3 1.27l9.344-5.891a1.5 1.5 0 0 0 0-2.538L6.3 2.841Z"
				/>
			</svg>
			Start trip
		</button>
	{/if}
{:else}
	<div
		class="rounded-xl border {variant === 'drive' ? 'p-4 sm:p-6' : 'p-3'} {isRunning
			? 'border-teal-200 bg-teal-50/90 dark:border-teal-500/30 dark:bg-teal-950/50'
			: 'border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-950/50'}"
	>
		{#if variant === 'drive'}
			<div class="flex flex-col items-center text-center">
				<span
					class="inline-flex items-center gap-2 text-sm font-semibold tracking-wide uppercase {isRunning
						? 'text-teal-800 dark:text-teal-300'
						: 'text-amber-800 dark:text-amber-300'}"
				>
					{#if isRunning}
						<span class="relative flex size-2.5" aria-hidden="true">
							<span
								class="absolute inline-flex size-full animate-ping rounded-full bg-teal-500 opacity-75"
							></span>
							<span class="relative inline-flex size-2.5 rounded-full bg-teal-600 dark:bg-teal-400"
							></span>
						</span>
						Timing trip
					{:else}
						Trip finished — save it?
					{/if}
				</span>
				<span
					class="mt-3 font-mono text-6xl font-bold tracking-tight tabular-nums sm:text-7xl {isRunning
						? 'text-slate-950 dark:text-slate-100'
						: 'text-amber-950 dark:text-amber-100'}"
					role="timer"
					aria-live="off"
				>
					{formatClock(tripTimers.elapsedSeconds(trip))}
				</span>
				{#if isRunning}
					<p class="mt-2 text-xs font-medium text-teal-800 dark:text-teal-300">
						{#if trip.stopPin}
							Auto-stop on · {tripTimers.wakeLockActive
								? 'Screen kept awake'
								: 'Keep this page open'}
						{:else if tripTimers.wakeLockActive}
							Screen kept awake while timing
						{/if}
					</p>
				{/if}
			</div>
		{:else}
			<div class="flex items-center justify-between gap-3 px-1">
				<span
					class="flex items-center gap-2 text-sm font-medium {isRunning
						? 'text-teal-800 dark:text-teal-300'
						: 'text-amber-800 dark:text-amber-300'}"
				>
					{#if isRunning}
						<span class="relative flex size-2.5" aria-hidden="true">
							<span
								class="absolute inline-flex size-full animate-ping rounded-full bg-teal-500 opacity-75"
							></span>
							<span class="relative inline-flex size-2.5 rounded-full bg-teal-600 dark:bg-teal-400"
							></span>
						</span>
						Timing trip
					{:else}
						Trip finished — save it?
					{/if}
				</span>
				<span
					class="font-mono text-3xl font-bold tracking-tight tabular-nums {isRunning
						? 'text-slate-950 dark:text-slate-100'
						: 'text-amber-950 dark:text-amber-100'}"
					role="timer"
					aria-live="off"
				>
					{formatClock(tripTimers.elapsedSeconds(trip))}
				</span>
			</div>
			{#if isRunning && trip.stopPin}
				<p class="mt-1.5 px-1 text-xs text-teal-800 dark:text-teal-300">
					Auto-stop is on. {tripTimers.wakeLockActive
						? 'Screen is kept awake while this page stays open.'
						: 'Keep this page open while driving; your browser may pause location updates in the background.'}
				</p>
			{/if}
		{/if}

		{#if isRunning}
			<button
				type="button"
				class="{variant === 'drive'
					? 'mt-6 h-20 text-xl'
					: 'mt-3 h-14 text-base'} flex w-full items-center justify-center gap-2.5 rounded-xl bg-red-600 font-semibold text-white shadow-sm transition hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 active:scale-[0.99] dark:shadow-none"
				onclick={() => tripTimers.stop(routeId)}
			>
				<svg class="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
					<rect x="4" y="4" width="12" height="12" rx="2" />
				</svg>
				Stop — I've arrived
			</button>
		{:else if confirmingDiscard}
			<div
				class="mt-4 rounded-xl border border-red-200 bg-white p-3 text-sm text-slate-800 dark:border-red-500/30 dark:bg-slate-900 dark:text-slate-200"
				role="group"
				aria-label="Confirm discarding trip"
			>
				<p class="font-medium text-slate-900 dark:text-slate-100">
					Discard this trip? Its time will not be saved.
				</p>
				<div class="mt-2.5 flex gap-2">
					<button
						type="button"
						class="h-11 flex-1 rounded-lg bg-red-600 px-3 font-semibold text-white transition-colors hover:bg-red-700"
						onclick={confirmDiscard}
					>
						Discard trip
					</button>
					<button
						type="button"
						class="h-11 flex-1 rounded-lg border border-slate-300 bg-white px-3 font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
						onclick={() => (confirmingDiscard = false)}
					>
						Keep
					</button>
				</div>
			</div>
		{:else}
			<div class="{variant === 'drive' ? 'mt-6' : 'mt-3'} grid gap-2">
				<button
					type="button"
					class="{variant === 'drive'
						? 'h-16 text-lg'
						: 'h-12 text-base'} w-full rounded-xl bg-slate-900 font-semibold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:shadow-none dark:hover:bg-white dark:focus-visible:outline-slate-200"
					onclick={() => tripTimers.save(routeId)}
					disabled={isSaving}
				>
					{isSaving ? 'Saving…' : 'Save trip'}
				</button>
				<div class="grid grid-cols-2 gap-2">
					<button
						type="button"
						class="h-11 rounded-xl border border-amber-300 bg-white text-sm font-semibold text-amber-950 transition hover:bg-amber-100/70 disabled:opacity-50 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
						onclick={() => tripTimers.resume(routeId)}
						disabled={isSaving}
					>
						Resume
					</button>
					<button
						type="button"
						class="h-11 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
						onclick={() => (confirmingDiscard = true)}
						disabled={isSaving}
					>
						Discard
					</button>
				</div>
			</div>
		{/if}

		{#if error}
			<p class="mt-2.5 px-1 text-sm font-medium text-red-700 dark:text-red-400" role="alert">
				{error}
			</p>
		{/if}
		{#if isRunning && locationError}
			<p class="mt-2.5 px-1 text-sm font-medium text-red-700 dark:text-red-400" role="alert">
				{locationError}
			</p>
		{/if}
	</div>
{/if}
