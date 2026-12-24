<script lang="ts">
	import { tick } from 'svelte';
	import Timer from '#lib/components/Timer.svelte';
	import { DEFAULT_STOP_RADIUS_METERS, type Point } from '#lib/geo.js';
	import {
		formatLastDriven,
		pluralize,
		type DriveGroupOption,
		type DriveNowSelection,
		type DriveNowStep
	} from '#lib/drive-now.js';
	import type { Route, Trip } from '#lib/server/db/schema.js';
	import { formatDuration, tripSeconds } from '#lib/stats.js';
	import { tripTimers } from '#lib/trip-timer.svelte.js';

	type DriveRoute = Route & { trips: Trip[] };

	interface Props {
		options: DriveGroupOption<DriveRoute>[];
		selection: DriveNowSelection;
		onselect: (next: { group: string; route?: number; from: DriveNowStep }) => void;
		onback: () => void;
		onexit: () => void;
	}

	const { options, selection, onselect, onback, onexit }: Props = $props();

	const requestedGroup = $derived(
		selection.group === undefined ? undefined : options.find((g) => g.key === selection.group)
	);
	// With a single group there is nothing to choose, so go straight to its routes.
	const group = $derived(requestedGroup ?? (options.length === 1 ? options[0] : undefined));
	const selected = $derived(
		selection.route === undefined
			? undefined
			: group?.routes.find((option) => option.route.id === selection.route)
	);
	const step = $derived<DriveNowStep>(selected ? 'drive' : group ? 'route' : 'group');
	// A group or route deleted elsewhere leaves earlier history entries pointing at the
	// same fallback screen, so only offer the full exit then.
	const isStale = $derived(
		(selection.group !== undefined && !requestedGroup) ||
			(selection.route !== undefined && !selected)
	);
	// the first screen the flow opened on has no earlier step to go back to
	const canGoBack = $derived(selection.depth > 1 && !isStale);
	const backLabel = $derived(
		selection.from === 'group'
			? 'Change group'
			: selection.from === 'route'
				? 'Change route'
				: 'Back'
	);

	const select = (next: { group: string; route?: number }) => onselect({ ...next, from: step });

	const stopPin = $derived<Point | null>(
		selected?.route.stopLatitude == null || selected.route.stopLongitude == null
			? null
			: { latitude: selected.route.stopLatitude, longitude: selected.route.stopLongitude }
	);
	const stopRadius = $derived(selected?.route.stopRadius ?? DEFAULT_STOP_RADIUS_METERS);
	const fastestOption = $derived(group?.routes.find((option) => option.isFastest));
	const selectedTrip = $derived(selected ? tripTimers.get(selected.route.id) : undefined);

	// Trips already being timed (other than the one on screen), so someone who
	// reloads mid-drive can jump straight back in.
	const inProgress = $derived(
		tripTimers.trips.flatMap((trip) => {
			if (trip.routeId === selected?.route.id) return [];
			const match = options.find((g) => g.routes.some((o) => o.route.id === trip.routeId));
			return match ? [{ trip, groupKey: match.key }] : [];
		})
	);

	// Saving a trip clears the timer back to "Start trip", so confirm the save explicitly.
	let savedTrip = $state<{ routeId: number; seconds: number | null } | null>(null);
	let lastSeen: { routeId: number; tripCount: number } | null = null;
	$effect(() => {
		if (!selected) {
			lastSeen = null;
			return;
		}
		const routeId = selected.route.id;
		const tripCount = selected.route.trips.length;
		if (lastSeen?.routeId === routeId && tripCount > lastSeen.tripCount) {
			// trips are loaded newest first
			savedTrip = { routeId, seconds: tripSeconds(selected.route.trips[0]) };
		}
		lastSeen = { routeId, tripCount };
	});
	$effect(() => {
		// a new trip, or a different route, replaces the confirmation
		if (savedTrip && (selectedTrip || savedTrip.routeId !== selected?.route.id)) savedTrip = null;
	});

	let heading = $state<HTMLHeadingElement>();

	// Each step replaces the whole view, so start at the top and move focus to the new heading.
	$effect(() => {
		void [step, group?.key, selected?.route.id];
		let cancelled = false;
		void tick().then(() => {
			if (cancelled) return;
			window.scrollTo?.({ top: 0 });
			heading?.focus({ preventScroll: true });
		});
		return () => {
			cancelled = true;
		};
	});

	const handleWindowKeydown = (event: KeyboardEvent) => {
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		const target = event.target as HTMLElement | null;
		if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
		event.preventDefault();
		onexit();
	};
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#snippet chevron()}
	<svg
		class="size-6 shrink-0 text-slate-400 dark:text-slate-500"
		viewBox="0 0 20 20"
		fill="currentColor"
		aria-hidden="true"
	>
		<path
			fill-rule="evenodd"
			d="M8.22 5.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06-1.06L11.94 10 8.22 6.28a.75.75 0 0 1 0-1.06Z"
			clip-rule="evenodd"
		/>
	</svg>
{/snippet}

{#snippet tripsInProgress()}
	{#if inProgress.length > 0}
		<ul class="grid gap-2" aria-label="Trips in progress">
			{#each inProgress as { trip, groupKey } (trip.routeId)}
				{@const isRunning = trip.endTime === null}
				<li>
					<button
						type="button"
						class="flex min-h-16 w-full items-center gap-3 rounded-2xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-teal-600 dark:focus-visible:outline-teal-400 {isRunning
							? 'border-teal-300 bg-teal-50 hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-950/50 dark:hover:bg-teal-950/80'
							: 'border-amber-300 bg-amber-50 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-950/50 dark:hover:bg-amber-950/80'}"
						onclick={() => select({ group: groupKey, route: trip.routeId })}
					>
						<span
							class="size-2.5 shrink-0 rounded-full {isRunning
								? 'animate-pulse bg-teal-500'
								: 'bg-amber-500'}"
							aria-hidden="true"
						></span>
						<span class="min-w-0 flex-1">
							<span
								class="block text-sm font-medium {isRunning
									? 'text-teal-800 dark:text-teal-300'
									: 'text-amber-800 dark:text-amber-300'}"
							>
								{isRunning ? 'Trip in progress' : 'Finished trip to save'}
							</span>
							<span class="block truncate text-lg font-semibold text-slate-900 dark:text-slate-100">
								{trip.routeName}
							</span>
						</span>
						{@render chevron()}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

<section class="mx-auto grid max-w-2xl gap-5" aria-labelledby="drive-now-heading">
	<div class="flex items-center justify-between gap-2">
		{#if canGoBack}
			<button
				type="button"
				class="-ml-2 inline-flex min-h-12 items-center gap-1 rounded-xl px-3 py-2 text-base font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:focus-visible:outline-teal-400"
				onclick={onback}
			>
				<svg class="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
					<path
						fill-rule="evenodd"
						d="M11.78 5.22a.75.75 0 0 1 0 1.06L8.06 10l3.72 3.72a.75.75 0 1 1-1.06 1.06l-4.25-4.25a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 0 1 1.06 0Z"
						clip-rule="evenodd"
					/>
				</svg>
				{backLabel}
			</button>
		{:else}
			<span class="text-sm font-semibold tracking-wide text-teal-700 uppercase dark:text-teal-400">
				Drive now
			</span>
		{/if}
		<button
			type="button"
			class="-mr-2 inline-flex min-h-12 items-center gap-1.5 rounded-xl px-3 py-2 text-base font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:focus-visible:outline-teal-400"
			onclick={onexit}
		>
			<svg class="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
				<path
					d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z"
				/>
			</svg>
			{step === 'drive' ? 'All routes' : 'Close'}
		</button>
	</div>

	{#if step === 'group'}
		<h1
			id="drive-now-heading"
			bind:this={heading}
			tabindex="-1"
			class="text-2xl font-semibold tracking-tight text-slate-900 outline-none dark:text-slate-100"
		>
			Where are you headed?
		</h1>
	{:else if step === 'route' && group}
		<div>
			<p class="text-sm font-medium text-slate-500 dark:text-slate-400">{group.name}</p>
			<h1
				id="drive-now-heading"
				bind:this={heading}
				tabindex="-1"
				class="text-2xl font-semibold tracking-tight text-slate-900 outline-none dark:text-slate-100"
			>
				Which route are you taking?
			</h1>
		</div>
	{/if}

	{#if step !== 'drive'}{@render tripsInProgress()}{/if}

	{#if step === 'group'}
		<ul class="grid gap-3">
			{#each options as option (option.key)}
				<li>
					<button
						type="button"
						class="flex min-h-20 w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-teal-400 hover:bg-teal-50/40 focus-visible:outline-2 focus-visible:outline-teal-600 active:scale-[0.99] sm:p-5 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:inset-ring dark:inset-ring-white/5 dark:hover:border-teal-500/60 dark:hover:bg-slate-800/80 dark:focus-visible:outline-teal-400"
						onclick={() => select({ group: option.key })}
					>
						<span class="min-w-0 flex-1">
							<span
								class="block text-lg leading-snug font-semibold break-words text-slate-900 dark:text-slate-100"
							>
								{option.name}
							</span>
							<span class="mt-1 block text-sm text-slate-600 dark:text-slate-400">
								{pluralize(option.routes.length, 'route')} · {formatLastDriven(option.lastDriven)}
							</span>
							{#if option.fastestRouteName}
								<span class="mt-0.5 block truncate text-sm text-emerald-700 dark:text-emerald-400">
									Fastest so far: {option.fastestRouteName}
								</span>
							{/if}
						</span>
						{@render chevron()}
					</button>
				</li>
			{/each}
		</ul>
	{:else if step === 'route' && group}
		<ul class="grid gap-3">
			{#each group.routes as option (option.route.id)}
				{@const activeTrip = tripTimers.get(option.route.id)}
				<li>
					<button
						type="button"
						class="flex min-h-20 w-full items-center gap-3 rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:border-teal-400 hover:bg-teal-50/40 focus-visible:outline-2 focus-visible:outline-teal-600 active:scale-[0.99] sm:p-5 dark:bg-slate-900 dark:shadow-none dark:inset-ring dark:inset-ring-white/5 dark:hover:border-teal-500/60 dark:hover:bg-slate-800/80 dark:focus-visible:outline-teal-400 {option.isFastest
							? 'border-emerald-300 dark:border-emerald-500/40'
							: 'border-slate-200 dark:border-slate-800'}"
						onclick={() => select({ group: group.key, route: option.route.id })}
					>
						<span class="min-w-0 flex-1">
							<span class="flex flex-wrap items-center gap-x-2 gap-y-1">
								<span
									class="text-lg leading-snug font-semibold break-words text-slate-900 dark:text-slate-100"
								>
									{option.route.name}
								</span>
								{#if option.isFastest}
									<span
										class="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
									>
										Fastest
									</span>
								{/if}
								{#if activeTrip?.endTime === null}
									<span
										class="rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-800 dark:bg-teal-500/15 dark:text-teal-300"
									>
										Timing now
									</span>
								{:else if activeTrip}
									<span
										class="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
									>
										Unsaved trip
									</span>
								{/if}
							</span>
							<span class="mt-1 block text-sm text-slate-600 dark:text-slate-400">
								{#if option.stats.averageSeconds !== null}
									<span class="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
										{formatDuration(option.stats.averageSeconds)}
									</span>
									avg · {pluralize(option.stats.tripCount, 'trip')} · {formatLastDriven(
										option.lastDriven
									)}
								{:else}
									No trips yet
								{/if}
							</span>
						</span>
						{@render chevron()}
					</button>
				</li>
			{/each}
		</ul>
	{:else if selected && group}
		<div
			class="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:inset-ring dark:inset-ring-white/5"
		>
			<div>
				<p class="text-sm font-medium text-slate-500 dark:text-slate-400">{group.name}</p>
				<h1
					id="drive-now-heading"
					bind:this={heading}
					tabindex="-1"
					class="text-2xl leading-tight font-bold tracking-tight break-words text-slate-900 outline-none sm:text-3xl dark:text-slate-100"
				>
					{selected.route.name}
				</h1>
			</div>

			{#if !selectedTrip}
				{#if selected.stats.averageSeconds !== null}
					<dl
						class="grid grid-cols-3 divide-x divide-slate-200/80 rounded-xl bg-slate-50 py-2.5 text-center dark:divide-slate-800 dark:bg-slate-950/60"
					>
						<div class="px-2">
							<dt
								class="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400"
							>
								Average
							</dt>
							<dd
								class="mt-0.5 font-mono text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100"
							>
								{formatDuration(selected.stats.averageSeconds)}
							</dd>
						</div>
						<div class="px-2">
							<dt
								class="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400"
							>
								Best
							</dt>
							<dd
								class="mt-0.5 font-mono text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100"
							>
								{formatDuration(selected.stats.bestSeconds ?? 0)}
							</dd>
						</div>
						<div class="px-2">
							<dt
								class="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400"
							>
								Trips
							</dt>
							<dd
								class="mt-0.5 font-mono text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100"
							>
								{selected.stats.tripCount}
							</dd>
						</div>
					</dl>
					{#if selected.isFastest}
						<p class="text-sm font-medium text-emerald-700 dark:text-emerald-400">
							The fastest route in this group so far.
						</p>
					{:else if fastestOption && fastestOption.stats.averageSeconds !== null}
						<p class="text-sm text-slate-600 dark:text-slate-400">
							Fastest so far: <span class="font-medium text-slate-900 dark:text-slate-100">
								{fastestOption.route.name}
							</span>
							(<span class="font-mono tabular-nums">
								{formatDuration(fastestOption.stats.averageSeconds)}
							</span> avg)
						</p>
					{/if}
				{:else}
					<p
						class="rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-600 dark:bg-slate-950/60 dark:text-slate-400"
					>
						No trips on this route yet. This one will be the first.
					</p>
				{/if}
			{/if}

			{#if savedTrip}
				<div
					class="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-500/30 dark:bg-emerald-950/50"
					role="status"
				>
					<p class="font-semibold text-emerald-800 tabular-nums dark:text-emerald-300">
						Trip saved{savedTrip.seconds !== null ? ` · ${formatDuration(savedTrip.seconds)}` : ''}
					</p>
					<button
						type="button"
						class="min-h-12 shrink-0 rounded-xl bg-emerald-700 px-5 font-semibold text-white transition-colors hover:bg-emerald-800 dark:hover:bg-emerald-600"
						onclick={onexit}
					>
						Done
					</button>
				</div>
			{:else if !selectedTrip}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					{stopPin
						? 'The timer stops by itself when you reach your auto-stop pin.'
						: 'Tap Stop when you arrive. Set an auto-stop pin from All routes to stop it automatically.'}
				</p>
			{/if}

			<Timer
				routeId={selected.route.id}
				routeName={selected.route.name}
				{stopPin}
				{stopRadius}
				variant="drive"
			/>
		</div>

		{@render tripsInProgress()}
	{/if}
</section>
