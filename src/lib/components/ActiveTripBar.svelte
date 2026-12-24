<script lang="ts">
	import { formatClock } from '#lib/stats.js';
	import { tripTimers } from '#lib/trip-timer.svelte.js';
	import { page } from '$app/state';
	import { fly } from 'svelte/transition';

	// The "Drive now" flow shows its own timer and in-progress shortcuts, and this bar's
	// links point at route cards that aren't rendered while it's open.
	const isDriveNowOpen = $derived(page.state.driveNow !== undefined);
	let barHeight = $state(0);

	const revealRoute = (event: MouseEvent, routeId: number) => {
		event.preventDefault();
		window.dispatchEvent(new CustomEvent('route-picker:reveal-route', { detail: { routeId } }));
	};
</script>

{#if tripTimers.trips.length > 0 && !isDriveNowOpen}
	<div
		bind:clientHeight={barHeight}
		class="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 dark:shadow-none"
		transition:fly={{ y: 80, duration: 200 }}
		role="region"
		aria-label="Trips in progress"
	>
		<ul class="mx-auto grid max-w-6xl divide-y divide-slate-100 px-4 dark:divide-slate-800">
			{#each tripTimers.trips as trip (trip.routeId)}
				{@const isRunning = trip.endTime === null}
				{@const saveError = tripTimers.errors[trip.routeId]}
				<li class="py-2.5">
					<div class="flex items-center gap-3">
						<span
							class="size-2.5 shrink-0 rounded-full {isRunning
								? 'animate-pulse bg-teal-500'
								: 'bg-amber-500'}"
							aria-hidden="true"
						></span>
						<a
							href="#route-{trip.routeId}-heading"
							class="min-w-0 flex-1 rounded-md focus-visible:outline-2 focus-visible:outline-teal-600 dark:focus-visible:outline-teal-400"
							onclick={(event) => revealRoute(event, trip.routeId)}
						>
							<span class="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
								{trip.routeName}
							</span>
							<span class="block text-xs text-slate-600 dark:text-slate-400">
								{isRunning
									? tripTimers.locationErrors[trip.routeId]
										? 'Location unavailable · stop manually'
										: trip.stopPin
											? 'Timing trip · auto-stop on'
											: 'Timing trip'
									: 'Finished — not saved yet'}
							</span>
						</a>
						<span
							class="font-mono text-xl font-bold tracking-tight text-slate-950 tabular-nums dark:text-slate-100"
						>
							{formatClock(tripTimers.elapsedSeconds(trip))}
						</span>
						{#if isRunning}
							<button
								type="button"
								class="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700"
								onclick={() => tripTimers.stop(trip.routeId)}
							>
								Stop
							</button>
						{:else}
							<div class="flex items-center gap-1.5">
								<button
									type="button"
									class="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm font-semibold text-amber-950 transition-colors hover:bg-amber-100 disabled:opacity-60 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
									onclick={() => tripTimers.resume(trip.routeId)}
									disabled={tripTimers.isSaving(trip.routeId)}
								>
									Resume
								</button>
								<button
									type="button"
									class="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
									onclick={() => tripTimers.save(trip.routeId)}
									disabled={tripTimers.isSaving(trip.routeId)}
								>
									{tripTimers.isSaving(trip.routeId) ? 'Saving…' : 'Save'}
								</button>
							</div>
						{/if}
					</div>
					{#if saveError}
						<p class="mt-1.5 text-xs font-medium text-red-700 dark:text-red-400" role="alert">
							{saveError}
						</p>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
	<!-- keeps the end of the page reachable above the fixed bar -->
	<div
		style:height={barHeight > 0 ? `${barHeight}px` : `${tripTimers.trips.length * 4.5 + 1.5}rem`}
		aria-hidden="true"
	></div>
{/if}
