<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { tick, type Snippet } from 'svelte';
	import { slide } from 'svelte/transition';
	import { isCollapsed, setCollapsed } from '#lib/collapsed.js';
	import RouteCard from '#lib/components/RouteCard.svelte';
	import type { Route, RouteGroup, Trip } from '#lib/server/db/schema.js';
	import { formatDuration, rankRoutes } from '#lib/stats.js';

	interface Props {
		// stable id used to remember whether the section is collapsed
		sectionId: string;
		routes: (Route & { trips: Trip[] })[];
		groups: RouteGroup[];
		routeGroupId?: number | null;
		addRouteLabel: string;
		heading: Snippet;
		// replaces the heading while e.g. renaming, so the toggle button isn't in the way
		headingEditor?: Snippet;
		headerBanner?: Snippet;
		actions?: Snippet;
	}

	const {
		sectionId,
		routes,
		groups,
		routeGroupId = null,
		addRouteLabel,
		heading,
		headingEditor,
		headerBanner,
		actions
	}: Props = $props();

	let isOpen = $derived(!isCollapsed(sectionId));
	let newRouteName = $state('');
	let isAddingRoute = $state(false);
	let addRouteError = $state('');

	const toggle = () => {
		isOpen = !isOpen;
		setCollapsed(sectionId, !isOpen);
	};

	const ranked = $derived(rankRoutes(routes));
	const slowestAverage = $derived(ranked.at(-1)?.stats.averageSeconds ?? 0);
	const fastestId = $derived(ranked.length > 1 ? ranked[0].route.id : null);

	// Auto-expand collapsed sections when ActiveTripBar jumps to one of our routes
	$effect(() => {
		const handleRevealRoute = (event: Event) => {
			const routeId = (event as CustomEvent<{ routeId: number }>).detail?.routeId;
			if (!routes.some((r) => r.id === routeId)) return;
			if (!isOpen) {
				isOpen = true;
				setCollapsed(sectionId, false);
			}
			void tick().then(() => {
				document
					.getElementById(`route-${routeId}-heading`)
					?.scrollIntoView({ behavior: 'smooth', block: 'center' });
			});
		};
		window.addEventListener('route-picker:reveal-route', handleRevealRoute);
		return () => window.removeEventListener('route-picker:reveal-route', handleRevealRoute);
	});

	const handleAddRoute: SubmitFunction = ({ formData, cancel }) => {
		const name = newRouteName.trim();
		if (!name) {
			cancel();
			return;
		}
		formData.set('routeName', name);
		isAddingRoute = true;
		addRouteError = '';

		return async ({ result, update }) => {
			if (result.type === 'success' && result.data?.success !== false) {
				newRouteName = '';
			} else {
				const error =
					(result.type === 'failure' || result.type === 'success') &&
					typeof result.data?.error === 'string'
						? result.data.error
						: 'Could not add route. Try again.';
				addRouteError = error;
			}
			await update({ reset: false });
			isAddingRoute = false;
		};
	};
</script>

<section
	class="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100/60 dark:border-slate-800 dark:bg-slate-900/40"
	aria-labelledby="section-{sectionId}-heading"
>
	<div class="flex items-center gap-2 py-2 pr-2 pl-2 sm:pl-3">
		{#if headingEditor}
			<div class="flex-1 py-1 pl-1">{@render headingEditor()}</div>
		{:else}
			<button
				type="button"
				class="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-1.5 text-left transition-colors hover:bg-slate-200/60 focus-visible:outline-2 focus-visible:outline-teal-600 dark:hover:bg-slate-800/70 dark:focus-visible:outline-teal-400"
				onclick={toggle}
				aria-expanded={isOpen}
				aria-controls="section-{sectionId}-content"
			>
				<svg
					class="size-5 shrink-0 text-slate-500 transition-transform duration-200 dark:text-slate-400 {isOpen
						? 'rotate-90'
						: ''}"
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
				<h2
					id="section-{sectionId}-heading"
					class="flex min-w-0 items-baseline gap-2 text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100"
				>
					<span class="truncate">{@render heading()}</span>
					<span class="shrink-0 text-sm font-normal text-slate-500 dark:text-slate-400">
						{routes.length}
						{routes.length === 1 ? 'route' : 'routes'}
					</span>
				</h2>
			</button>
		{/if}

		{@render actions?.()}
	</div>

	{@render headerBanner?.()}

	{#if isOpen}
		<div
			id="section-{sectionId}-content"
			transition:slide|local
			class="grid gap-4 px-2 pb-2 sm:px-3 sm:pb-3"
		>
			{#if ranked.length > 1}
				<div
					class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:inset-ring dark:inset-ring-white/5"
				>
					<h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">How they compare</h3>
					<p class="text-xs text-slate-500 dark:text-slate-400">Average trip time, fastest first</p>
					<ol class="mt-3 grid gap-3">
						{#each ranked as { route, stats, deltaSeconds }, i (route.id)}
							<li
								class="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1.5 text-sm"
							>
								<span
									class="text-center font-mono text-xs font-bold {i === 0
										? 'text-emerald-700 dark:text-emerald-400'
										: 'text-slate-500 dark:text-slate-400'}"
								>
									{i + 1}
								</span>
								<span class="truncate font-medium text-slate-800 dark:text-slate-200">
									{route.name}
								</span>
								<span class="text-right tabular-nums">
									<span
										class="font-mono text-base font-bold tracking-tight text-slate-950 dark:text-slate-100"
									>
										{formatDuration(stats.averageSeconds!)}
									</span>
									{#if i === 0}
										<span
											class="ml-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
										>
											fastest
										</span>
									{:else}
										<span
											class="ml-1.5 font-mono text-xs font-medium text-slate-500 dark:text-slate-400"
										>
											+{formatDuration(deltaSeconds)}
										</span>
									{/if}
								</span>
								<div
									class="col-start-2 col-end-4 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
								>
									<div
										class="h-full rounded-full {i === 0
											? 'bg-emerald-500'
											: 'bg-slate-300 dark:bg-slate-600'}"
										style:width="{(stats.averageSeconds! / slowestAverage) * 100}%"
									></div>
								</div>
							</li>
						{/each}
					</ol>
					{#if ranked.some((r) => r.stats.tripCount < 3)}
						<p class="mt-3 text-xs text-slate-500 dark:text-slate-400">
							Tip: a few more trips per route will make this comparison more reliable.
						</p>
					{/if}
				</div>
			{/if}

			{#if routes.length > 0}
				<div class="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
					{#each routes as route (route.id)}
						<RouteCard {route} {groups} isFastest={route.id === fastestId} />
					{/each}
				</div>
			{/if}

			<div class="grid gap-1.5">
				<form
					method="POST"
					action="?/postRoute"
					use:enhance={handleAddRoute}
					class="flex gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/60 p-2 dark:border-slate-700 dark:bg-slate-900/60"
				>
					{#if routeGroupId !== null}
						<input type="hidden" name="routeGroupId" value={routeGroupId} />
					{/if}
					<label class="sr-only" for="section-{sectionId}-new-route">{addRouteLabel}</label>
					<input
						id="section-{sectionId}-new-route"
						type="text"
						name="routeName"
						placeholder={addRouteLabel}
						maxlength="100"
						bind:value={newRouteName}
						oninput={() => (addRouteError = '')}
						class="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-2 text-sm outline-none placeholder:text-slate-500 focus:border-slate-300 focus:bg-white dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-slate-700 dark:focus:bg-slate-950"
					/>
					<button
						type="submit"
						class="shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
						disabled={isAddingRoute || !newRouteName.trim()}
					>
						Add route
					</button>
				</form>
				{#if addRouteError}
					<p class="px-2 text-xs font-medium text-red-700 dark:text-red-400" role="alert">
						{addRouteError}
					</p>
				{/if}
			</div>
		</div>
	{/if}
</section>
