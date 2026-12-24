<script lang="ts">
	import { enhance, type ActionResult } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { postAction } from '#lib/actions.js';
	import Timer from '#lib/components/Timer.svelte';
	import TripMap from '#lib/components/TripMap.svelte';
	import StopPinMap from '#lib/components/StopPinMap.svelte';
	import {
		DEFAULT_STOP_RADIUS_METERS,
		endpointOffsets,
		formatDistance,
		STOP_RADIUS_OPTIONS,
		type Point,
		type StopRadius
	} from '#lib/geo.js';
	import type { Route, RouteGroup, Trip } from '#lib/server/db/schema.js';
	import { formatDuration, formatTripDate, getRouteStats, tripSeconds } from '#lib/stats.js';
	import { tripTimers } from '#lib/trip-timer.svelte.js';
	import type { Location } from '#lib/types.js';
	import { slide } from 'svelte/transition';

	interface Props {
		route: Route & {
			trips: Trip[];
		};
		groups?: RouteGroup[];
		isFastest?: boolean;
	}

	const props: Props = $props();

	const route = $derived(props.route);

	// Inline editing state management
	let isEditing = $state(false);
	let editingName = $state('');
	let optimisticName = $state<string | null>(null);
	let isSubmitting = $state(false);
	let editError = $state('');
	let editInput = $state<HTMLInputElement>();
	let editForm = $state<HTMLFormElement>();
	let editButton = $state<HTMLButtonElement>();
	let statusAnnouncement = $state('');

	let isTripsOpen = $state(false);
	let isMapOpen = $state(false);
	let isPinOpen = $state(false);
	let pinError = $state('');
	let savingPin = $state(false);
	let moveForm = $state<HTMLFormElement>();

	// Inline two-step delete confirmations (replacing native window.confirm)
	let confirmingRouteDelete = $state(false);
	let isDeletingRoute = $state(false);
	let confirmingTripDeleteId = $state<number | null>(null);
	let isDeletingTripId = $state<number | null>(null);
	let actionError = $state('');

	const displayName = $derived(optimisticName ?? route.name);
	const activeTimer = $derived(tripTimers.get(route.id));

	const isValidLocation = (loc: unknown): loc is Location => {
		if (!loc || typeof loc !== 'object') return false;
		const l = loc as Record<string, unknown>;
		if (!l.coords || typeof l.coords !== 'object') return false;
		const c = l.coords as Record<string, unknown>;
		return typeof c.latitude === 'number' && typeof c.longitude === 'number';
	};

	const hasLocationData = $derived(
		route.trips.some(
			(trip) =>
				isValidLocation(trip.startLocation) ||
				isValidLocation(trip.endLocation) ||
				(Array.isArray(trip.path) && trip.path.some(isValidLocation))
		)
	);

	const stats = $derived(getRouteStats(route.trips));
	const starts = $derived(endpointOffsets(route.trips, (trip) => trip.startLocation));
	const ends = $derived(endpointOffsets(route.trips, (trip) => trip.endLocation));
	// Route data comes from the page load and is not deeply reactive, so mutating
	// `route` does nothing. These deriveds are overwritten locally after a save for
	// instant feedback, then reset from `route` when the invalidated page data reloads.
	let stopPin = $derived<Point | null>(
		route.stopLatitude === null || route.stopLongitude === null
			? null
			: {
					latitude: route.stopLatitude,
					longitude: route.stopLongitude
				}
	);
	let stopRadius = $derived(route.stopRadius ?? DEFAULT_STOP_RADIUS_METERS);

	$effect(() => {
		if (optimisticName !== null && route.name === optimisticName) {
			optimisticName = null;
		}
	});

	const setStopPin = async (point: Point | null) => {
		if (savingPin) return;
		savingPin = true;
		pinError = '';
		const saved = await postAction('setStopPin', {
			routeId: route.id,
			...(point ? { ...point, radius: stopRadius } : { clear: 'true' })
		});
		if (saved) stopPin = point;
		else pinError = 'Could not save the stop pin. Try again.';
		savingPin = false;
		// Refresh page data so a remounted card (e.g. after collapsing its section) sees the save.
		if (saved) void invalidateAll();
	};
	const setStopRadius = async (radius: StopRadius) => {
		if (savingPin || radius === stopRadius) return;
		savingPin = true;
		pinError = '';
		const saved = await postAction('setStopPin', {
			routeId: route.id,
			radius
		});
		if (saved) stopRadius = radius;
		else pinError = 'Could not save the stop radius. Try again.';
		savingPin = false;
		if (saved) void invalidateAll();
	};

	const confirmDeleteRoute = async () => {
		if (isDeletingRoute) return;
		isDeletingRoute = true;
		actionError = '';
		const deleted = await postAction('deleteRoute', { id: route.id });
		isDeletingRoute = false;
		if (deleted) {
			confirmingRouteDelete = false;
			tripTimers.discard(route.id);
			await invalidateAll();
		} else {
			actionError = 'Could not delete this route. Try again.';
		}
	};

	const confirmDeleteTrip = async (trip: Trip) => {
		if (isDeletingTripId !== null) return;
		isDeletingTripId = trip.id;
		actionError = '';
		const deleted = await postAction('deleteTrip', { id: trip.id });
		isDeletingTripId = null;
		if (deleted) {
			confirmingTripDeleteId = null;
			await invalidateAll();
		} else {
			actionError = 'Could not delete this trip. Try again.';
		}
	};

	// Inline editing methods
	const startEdit = () => {
		isEditing = true;
		confirmingRouteDelete = false;
		editingName = displayName;
		editError = '';
		statusAnnouncement =
			'Edit mode activated. Type new route name and press Enter to save or Escape to cancel.';

		// Focus and select text after DOM update
		setTimeout(() => {
			if (editInput) {
				editInput.focus();
				editInput.select();
			}
		}, 0);
	};

	const cancelEdit = () => {
		isEditing = false;
		editingName = '';
		editError = '';
		statusAnnouncement = 'Edit cancelled. Route name unchanged.';

		// Return focus to the edit button
		setTimeout(() => {
			if (editButton) {
				editButton.focus();
			}
		}, 0);
	};

	// Client-side validation for empty or whitespace-only names
	const validateRouteName = (name: string): string | null => {
		const trimmedName = name.trim();
		if (!trimmedName) {
			return 'Route name cannot be empty';
		}
		if (trimmedName.length > 100) {
			return 'Route name cannot exceed 100 characters';
		}
		return null;
	};

	const saveEdit = async () => {
		const validationError = validateRouteName(editingName);
		if (validationError) {
			editError = validationError;
			return;
		}

		if (editForm) {
			editForm.requestSubmit();
		}
	};

	// Form submission handler using SvelteKit's enhance
	const handleFormSubmit = ({ formData, cancel }: { formData: FormData; cancel: () => void }) => {
		const validationError = validateRouteName(editingName);
		if (validationError) {
			editError = validationError;
			cancel();
			return;
		}

		const trimmedName = editingName.trim();
		formData.set('newName', trimmedName);
		optimisticName = trimmedName;
		isSubmitting = true;
		editError = '';

		return async ({
			result,
			update
		}: {
			result: ActionResult<
				Record<string, unknown> | undefined,
				Record<string, unknown> | undefined
			>;
			update: (options?: { reset?: boolean; invalidateAll?: boolean } | undefined) => Promise<void>;
		}) => {
			try {
				if (result.type === 'success') {
					isEditing = false;
					editingName = '';
					statusAnnouncement = `Route name successfully updated to "${trimmedName}".`;

					setTimeout(() => {
						if (editButton) {
							editButton.focus();
						}
					}, 0);

					await update();
				} else if (result.type === 'failure') {
					optimisticName = null;
					const errorMessage = (result.data?.error as string) || 'Failed to update route name';
					editError = errorMessage;
					statusAnnouncement = `Error: ${errorMessage}`;
				} else if (result.type === 'error') {
					optimisticName = null;
					const errorMessage = 'An unexpected error occurred';
					editError = errorMessage;
					statusAnnouncement = `Error: ${errorMessage}`;
				} else {
					optimisticName = null;
					const errorMessage = 'Failed to update route name';
					editError = errorMessage;
					statusAnnouncement = `Error: ${errorMessage}`;
				}
			} catch (error) {
				console.error('Error updating route name:', error);
				optimisticName = null;
				const errorMessage = 'Network error occurred';
				editError = errorMessage;
				statusAnnouncement = `Error: ${errorMessage}`;
			} finally {
				isSubmitting = false;
			}
		};
	};

	const handleKeydown = (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			saveEdit();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			cancelEdit();
		}
	};

	// Real-time validation as user types
	const handleInput = () => {
		if (editError && editError.includes('cannot be empty')) {
			editError = '';
		}
	};

	// Clear status announcements after they've been read
	const clearStatusAnnouncement = () => {
		setTimeout(() => {
			statusAnnouncement = '';
		}, 1000);
	};

	$effect(() => {
		if (statusAnnouncement) {
			clearStatusAnnouncement();
		}
	});
</script>

<article
	class="flex flex-col gap-3.5 rounded-2xl border bg-white p-4 shadow-sm sm:p-5 dark:bg-slate-900 dark:shadow-none dark:inset-ring dark:inset-ring-white/5 {props.isFastest
		? 'border-emerald-300 ring-1 ring-emerald-300 dark:border-emerald-500/40 dark:ring-emerald-500/30'
		: 'border-slate-200 dark:border-slate-800'}"
	aria-labelledby="route-{route.id}-heading"
>
	<!-- Screen reader announcements for status changes -->
	<div aria-live="polite" aria-atomic="true" class="sr-only">
		{statusAnnouncement}
	</div>

	<header class="flex items-start justify-between gap-2">
		<div class="min-w-0 flex-1">
			{#if props.isFastest}
				<span
					class="mb-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
				>
					<svg class="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
						<path
							fill-rule="evenodd"
							d="M10.868 2.884c-.321-.772-1.415-.772-1.736 0l-1.83 4.401-4.753.381c-.833.067-1.171 1.107-.536 1.651l3.62 3.102-1.106 4.637c-.194.813.691 1.456 1.405 1.02L10 15.591l4.069 2.485c.713.436 1.598-.207 1.404-1.02l-1.106-4.637 3.62-3.102c.635-.544.297-1.584-.536-1.65l-4.752-.382-1.831-4.401Z"
							clip-rule="evenodd"
						/>
					</svg>
					Fastest on average
				</span>
			{/if}
			<h3
				id="route-{route.id}-heading"
				class="text-lg leading-snug font-semibold text-slate-900 dark:text-slate-100"
			>
				{#if isEditing}
					<form
						method="POST"
						action="?/updateRouteName"
						use:enhance={handleFormSubmit}
						bind:this={editForm}
						aria-label="Edit route name form"
						class="grid gap-2"
					>
						<input type="hidden" name="routeId" value={route.id} />
						<input
							type="text"
							name="newName"
							bind:value={editingName}
							onkeydown={handleKeydown}
							oninput={handleInput}
							class="w-full rounded-lg border bg-white px-2.5 py-1.5 text-base font-semibold transition-colors outline-none focus:ring-2 dark:bg-slate-950 dark:text-slate-100 {editError
								? 'border-red-500 focus:ring-red-200 dark:focus:ring-red-500/30'
								: 'border-teal-500 focus:ring-teal-200 dark:border-teal-400 dark:focus:ring-teal-500/30'}"
							disabled={isSubmitting}
							bind:this={editInput}
							placeholder="Enter route name"
							maxlength="100"
							required
							aria-label="Route name input field"
							aria-describedby={editError
								? `route-${route.id}-error`
								: `route-${route.id}-instructions`}
							aria-invalid={editError ? 'true' : 'false'}
						/>
						<div class="flex items-center gap-2">
							<button
								type="submit"
								class="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
								disabled={isSubmitting}
							>
								Save
							</button>
							<button
								type="button"
								class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
								onclick={cancelEdit}
								disabled={isSubmitting}
							>
								Cancel
							</button>
						</div>
						<p id="route-{route.id}-instructions" class="sr-only">
							Press Enter to save changes or Escape to cancel editing
						</p>
					</form>
				{:else}
					<button
						onclick={startEdit}
						bind:this={editButton}
						class="group -mx-1 inline-flex max-w-full items-start gap-1.5 rounded-md px-1 text-left transition-colors hover:text-teal-700 focus-visible:outline-2 focus-visible:outline-teal-600 dark:hover:text-teal-400 dark:focus-visible:outline-teal-400"
						disabled={isSubmitting}
						aria-label="Edit route name: {displayName}. Click to start editing."
						title="Rename route"
					>
						<span class="break-words">{displayName}</span>
						<svg
							class="mt-1 size-4 shrink-0 text-slate-500 transition-colors group-hover:text-teal-600 dark:text-slate-400 dark:group-hover:text-teal-400"
							viewBox="0 0 20 20"
							fill="currentColor"
							aria-hidden="true"
						>
							<path
								d="m5.433 13.917 1.262-3.155A4 4 0 0 1 7.58 9.42l6.92-6.918a2.121 2.121 0 0 1 3 3l-6.92 6.918c-.383.383-.84.685-1.343.886l-3.154 1.262a.5.5 0 0 1-.65-.65Z"
							/>
							<path
								d="M3.5 5.75c0-.69.56-1.25 1.25-1.25H10A.75.75 0 0 0 10 3H4.75A2.75 2.75 0 0 0 2 5.75v9.5A2.75 2.75 0 0 0 4.75 18h9.5A2.75 2.75 0 0 0 17 15.25V10a.75.75 0 0 0-1.5 0v5.25c0 .69-.56 1.25-1.25 1.25h-9.5c-.69 0-1.25-.56-1.25-1.25v-9.5Z"
							/>
						</svg>
					</button>
				{/if}
			</h3>
		</div>

		{#if !isEditing}
			<button
				type="button"
				class="-m-1 rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-red-500 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
				onclick={() => {
					confirmingRouteDelete = !confirmingRouteDelete;
					actionError = '';
				}}
				aria-label="Delete route: {displayName}"
				aria-expanded={confirmingRouteDelete}
				title="Delete this route"
			>
				<svg class="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
					<path
						fill-rule="evenodd"
						d="M8.75 1A2.75 2.75 0 0 0 6 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 1 0 .23 1.482l.149-.022.841 10.518A2.75 2.75 0 0 0 7.596 19h4.807a2.75 2.75 0 0 0 2.742-2.53l.841-10.52.149.023a.75.75 0 0 0 .23-1.482A41.03 41.03 0 0 0 14 4.193V3.75A2.75 2.75 0 0 0 11.25 1h-2.5ZM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4ZM8.58 7.72a.75.75 0 0 0-1.5.06l.3 7.5a.75.75 0 1 0 1.5-.06l-.3-7.5Zm4.34.06a.75.75 0 1 0-1.5-.06l-.3 7.5a.75.75 0 1 0 1.5.06l.3-7.5Z"
						clip-rule="evenodd"
					/>
				</svg>
			</button>
		{/if}
	</header>

	{#if confirmingRouteDelete}
		<div
			class="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-950 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
			role="group"
			aria-label="Confirm deleting route {displayName}"
		>
			<p class="font-medium">
				Delete "{displayName}"{route.trips.length > 0
					? ` and its ${route.trips.length} saved ${route.trips.length === 1 ? 'trip' : 'trips'}`
					: ''}{activeTimer
					? route.trips.length > 0
						? `, plus its ${activeTimer.endTime === null ? 'running' : 'unsaved'} timer`
						: ` and its ${activeTimer.endTime === null ? 'running' : 'unsaved'} timer`
					: ''}?
			</p>
			<div class="mt-2.5 flex gap-2">
				<button
					type="button"
					class="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
					onclick={confirmDeleteRoute}
					disabled={isDeletingRoute}
				>
					{isDeletingRoute ? 'Deleting…' : 'Delete route'}
				</button>
				<button
					type="button"
					class="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
					onclick={() => (confirmingRouteDelete = false)}
					disabled={isDeletingRoute}
				>
					Cancel
				</button>
			</div>
		</div>
	{/if}

	{#if editError}
		<div
			id="route-{route.id}-error"
			class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
			role="alert"
			aria-live="assertive"
		>
			<span class="font-medium">Error:</span>
			{editError}
		</div>
	{/if}

	{#if actionError}
		<p
			class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
			role="alert"
		>
			{actionError}
		</p>
	{/if}

	{#if isSubmitting}
		<div class="text-sm text-slate-500 dark:text-slate-400" role="status" aria-live="polite">
			Saving...
		</div>
	{/if}

	{#if stats.averageSeconds !== null}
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
					class="mt-0.5 font-mono text-xl font-bold tracking-tight text-slate-950 tabular-nums dark:text-slate-100"
				>
					{formatDuration(stats.averageSeconds)}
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
					{formatDuration(stats.bestSeconds ?? 0)}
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
					{stats.tripCount}
				</dd>
			</div>
		</dl>
	{:else}
		<p
			class="rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-600 dark:bg-slate-950/60 dark:text-slate-400"
		>
			No trips yet. Start the timer when you set off on this route and stop it when you arrive.
		</p>
	{/if}

	<Timer routeId={route.id} routeName={displayName} {stopPin} {stopRadius} variant="card" />

	{#if route.trips.length > 0}
		{#if starts.count > 1 || ends.count > 1}
			<p class="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
				Recorded points vary from their average:
				{#if starts.count > 1 && starts.maxMeters !== null}
					starts up to <strong class="font-mono text-slate-800 tabular-nums dark:text-slate-200">
						{formatDistance(starts.maxMeters)}
					</strong>{/if}{#if starts.count > 1 && ends.count > 1};{/if}
				{#if ends.count > 1 && ends.maxMeters !== null}
					ends up to <strong class="font-mono text-slate-800 tabular-nums dark:text-slate-200">
						{formatDistance(ends.maxMeters)}
					</strong>{/if}. Open trip history to check for outliers.
			</p>
		{/if}
		<div
			class="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
		>
			<div>
				<button
					type="button"
					class="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60"
					onclick={() => (isTripsOpen = !isTripsOpen)}
					aria-expanded={isTripsOpen}
				>
					<span>Trip history ({route.trips.length})</span>
					<svg
						class="size-4 text-slate-500 transition-transform duration-200 dark:text-slate-400 {isTripsOpen
							? 'rotate-180'
							: ''}"
						viewBox="0 0 20 20"
						fill="currentColor"
						aria-hidden="true"
					>
						<path
							fill-rule="evenodd"
							d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
							clip-rule="evenodd"
						/>
					</svg>
				</button>

				{#if isTripsOpen}
					<ul
						transition:slide
						class="max-h-72 divide-y divide-slate-100 overflow-auto dark:divide-slate-800"
					>
						{#each route.trips as trip, index (trip.id)}
							{@const seconds = tripSeconds(trip)}
							<li class="py-1.5 pr-1.5 pl-3 text-sm">
								<div class="flex items-center gap-2">
									<span class="min-w-0 flex-1 text-slate-700 dark:text-slate-200">
										{formatTripDate(trip.startTime, trip.endTime)}
										<span class="block text-xs text-slate-500 dark:text-slate-400">
											Start {starts.offsets[index] === null
												? 'unknown'
												: formatDistance(starts.offsets[index]) + ' from average'} · End {ends
												.offsets[index] === null
												? 'unknown'
												: formatDistance(ends.offsets[index]) + ' from average'}
										</span>
									</span>
									{#if seconds !== null}
										{#if seconds === stats.bestSeconds && stats.tripCount > 1}
											<span
												class="rounded-full bg-emerald-100 px-1.5 text-xs font-medium text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
											>
												Best
											</span>
										{/if}
										<span
											class="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100"
										>
											{formatDuration(seconds)}
										</span>
									{/if}
									<button
										type="button"
										class="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
										onclick={() =>
											(confirmingTripDeleteId =
												confirmingTripDeleteId === trip.id ? null : trip.id)}
										aria-label="Delete trip from {formatTripDate(trip.startTime, trip.endTime)}"
										aria-expanded={confirmingTripDeleteId === trip.id}
										title="Delete this trip"
									>
										<svg class="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
											<path
												d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z"
											/>
										</svg>
									</button>
								</div>
								{#if confirmingTripDeleteId === trip.id}
									<div
										class="mt-2 flex items-center justify-between gap-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-900 dark:bg-red-950/50 dark:text-red-200"
										role="group"
										aria-label="Confirm deleting trip"
									>
										<span>Delete this trip?</span>
										<div class="flex gap-1.5">
											<button
												type="button"
												class="rounded-md bg-red-600 px-2.5 py-1 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
												onclick={() => confirmDeleteTrip(trip)}
												disabled={isDeletingTripId === trip.id}
											>
												{isDeletingTripId === trip.id ? 'Deleting…' : 'Delete'}
											</button>
											<button
												type="button"
												class="rounded-md border border-red-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
												onclick={() => (confirmingTripDeleteId = null)}
												disabled={isDeletingTripId === trip.id}
											>
												Cancel
											</button>
										</div>
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			{#if hasLocationData}
				<div>
					<button
						type="button"
						class="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60"
						onclick={() => (isMapOpen = !isMapOpen)}
						aria-expanded={isMapOpen}
					>
						<span>Map of trips</span>
						<svg
							class="size-4 text-slate-500 transition-transform duration-200 dark:text-slate-400 {isMapOpen
								? 'rotate-180'
								: ''}"
							viewBox="0 0 20 20"
							fill="currentColor"
							aria-hidden="true"
						>
							<path
								fill-rule="evenodd"
								d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
								clip-rule="evenodd"
							/>
						</svg>
					</button>

					{#if isMapOpen}
						<div transition:slide class="p-2">
							<TripMap trips={route.trips} />
						</div>
					{/if}
				</div>
			{/if}
		</div>
	{/if}

	<footer class="mt-auto grid gap-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
		<div class="flex items-center justify-between gap-2">
			<div class="min-w-0">
				<p class="text-xs font-semibold text-slate-700 dark:text-slate-300">Auto-stop</p>
				<p class="truncate text-xs text-slate-500 dark:text-slate-400">
					{stopPin
						? `Pin set (${stopRadius} m radius) for new trips`
						: 'Stop the timer when you reach a pin'}
				</p>
			</div>
			<button
				type="button"
				class="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-teal-700 transition-colors hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-teal-400 dark:hover:bg-teal-950/50 dark:focus-visible:outline-teal-400"
				onclick={() => (isPinOpen = !isPinOpen)}
				aria-expanded={isPinOpen}
			>
				{isPinOpen ? 'Close map' : stopPin ? 'Move pin' : 'Set pin'}
			</button>
		</div>

		{#if isPinOpen}
			<div class="grid gap-2 pt-1">
				<p class="text-xs text-slate-600 dark:text-slate-400">
					Tap the destination on the map. The blue circle shows the {stopRadius} m auto-stop area, and
					red dots show earlier trip ends. Auto-stop works while this page receives location updates.
				</p>
				<div class="flex flex-wrap items-center justify-between gap-2">
					<span class="text-xs font-medium text-slate-700 dark:text-slate-300">Stop radius</span>
					<div
						class="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950"
						role="group"
						aria-label="Auto-stop radius"
					>
						{#each STOP_RADIUS_OPTIONS as option (option)}
							<button
								type="button"
								class="rounded-md px-2.5 py-1 text-xs font-medium transition-colors {stopRadius ===
								option
									? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
									: 'text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800'}"
								aria-pressed={stopRadius === option}
								disabled={savingPin}
								onclick={() => setStopRadius(option)}
							>
								{option} m
							</button>
						{/each}
					</div>
				</div>
				{#if stopRadius === 10}
					<p class="text-xs text-slate-500 dark:text-slate-400">
						10 m requires a strong GPS signal and may not trigger under heavy cover or indoors.
					</p>
				{/if}
				<StopPinMap trips={route.trips} pin={stopPin} radius={stopRadius} onselect={setStopPin} />
				{#if savingPin}<p class="text-xs text-slate-600 dark:text-slate-400" role="status">
						Saving…
					</p>{/if}
				{#if stopPin}
					<button
						type="button"
						class="justify-self-start text-xs font-medium text-red-700 hover:underline dark:text-red-400"
						onclick={() => setStopPin(null)}
						disabled={savingPin}
					>
						Remove stop pin
					</button>
				{/if}
				{#if pinError}<p role="alert" class="text-xs font-medium text-red-700 dark:text-red-400">
						{pinError}
					</p>{/if}
			</div>
		{/if}

		{#if props.groups && props.groups.length > 0}
			<form
				method="POST"
				action="?/moveRouteToGroup"
				use:enhance
				bind:this={moveForm}
				class="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400"
			>
				<input type="hidden" name="routeId" value={route.id} />
				<label for="route-{route.id}-group" class="font-medium text-slate-600 dark:text-slate-400">
					Group
				</label>
				<select
					id="route-{route.id}-group"
					name="groupId"
					class="min-w-0 max-w-48 flex-1 rounded-lg border border-slate-200 bg-slate-50 py-1 pr-7 pl-2 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 focus:border-teal-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-slate-600 dark:focus:border-teal-400 dark:focus:bg-slate-950"
					onchange={() => moveForm?.requestSubmit()}
					value={route.routeGroupId ?? ''}
				>
					<option value="">No group</option>
					{#each props.groups as group (group.id)}
						<option value={group.id}>{group.name}</option>
					{/each}
				</select>
			</form>
		{/if}
	</footer>
</article>
