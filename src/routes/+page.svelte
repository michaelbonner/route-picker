<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { authClient } from '#lib/auth-client.js';
	import { buildDriveOptions, type DriveNowStep } from '#lib/drive-now.js';
	import { isPasskeySupported, performPasskeySignIn } from '#lib/passkey.js';
	import DriveNow from '#lib/components/DriveNow.svelte';
	import RouteGroup from '#lib/components/RouteGroup.svelte';
	import RouteSection from '#lib/components/RouteSection.svelte';
	import whichRouteIsFaster from '#lib/images/car-route.svg';
	import whichRouteIsFasterDark from '#lib/images/car-route-dark.svg';
	import whichRouteIsFasterScreenshot from '#lib/images/which-route-is-faster-screenshot.avif';
	import whichRouteIsFasterScreenshotDark from '#lib/images/which-route-is-faster-screenshot-dark.avif';

	/**
	 * @typedef {Object} Props
	 * @property {import('./$types').PageData} data
	 */

	/** @type {Props} */
	const { data } = $props();
	const routes = $derived(data.routes);
	const groups = $derived(data.groups || []);

	// "Drive now" is shallow-routed so the phone's back button steps back through it. Anything
	// that reloads page data while it's open must use refreshAll: invalidateAll resets page.state.
	const driveOptions = $derived(buildDriveOptions(groups, routes));
	const driveNow = $derived(page.state.driveNow);

	let driveNowButton = $state<HTMLButtonElement>();

	// History navigation is async, so a double tap on a bumpy phone mount could fire twice
	// before the first one lands. Ignore further taps until `page.state` changes.
	let isNavigating = false;
	$effect(() => {
		void driveNow;
		isNavigating = false;
	});
	const navigateOnce = (go: () => void) => {
		if (isNavigating) return;
		isNavigating = true;
		go();
	};

	const setDriveNow = (state: App.PageState, replace = false) =>
		goto(resolve('/'), { shallow: true, state, replace });

	const openDriveNow = () => navigateOnce(() => setDriveNow({ driveNow: { depth: 1 } }));
	const selectDriveStep = (next: { group: string; route?: number; from: DriveNowStep }) =>
		navigateOnce(() => setDriveNow({ driveNow: { ...next, depth: (driveNow?.depth ?? 0) + 1 } }));
	const backDriveNow = () => navigateOnce(() => history.back());
	const exitDriveNow = () =>
		navigateOnce(() => {
			const depth = driveNow?.depth ?? 1;
			// Fewer entries behind us than we pushed (e.g. a restored tab) would make
			// history.go a silent no-op, so just clear the state in place.
			if (history.length <= depth) setDriveNow({}, true);
			else history.go(-depth);
		});

	// Put focus back on the button that opened the flow once it closes.
	let wasDriving = false;
	$effect(() => {
		const isDriving = driveNow !== undefined;
		if (wasDriving && !isDriving) void tick().then(() => driveNowButton?.focus());
		wasDriving = isDriving;
	});

	let newRouteName = $state('');
	let newGroupName = $state('');
	let isCreatingRoute = $state(false);
	let isCreatingGroup = $state(false);
	let createRouteError = $state('');
	let createGroupError = $state('');
	let isSigningInWithPasskey = $state(false);
	let passkeyError = $state<string | null>(null);
	let passkeySupported = $state(true);

	onMount(() => {
		passkeySupported = isPasskeySupported();
	});

	// Trims the named field, skips empty submissions and clears the input on success.
	const submitName =
		(
			field: string,
			getValue: () => string,
			setBusy: (busy: boolean) => void,
			clear: () => void,
			setError: (error: string) => void
		): SubmitFunction =>
		({ formData, cancel }) => {
			const value = getValue().trim();
			if (!value) {
				cancel();
				return;
			}
			formData.set(field, value);
			setBusy(true);
			setError('');

			return async ({ result, update }) => {
				if (result.type === 'success' && result.data?.success !== false) {
					clear();
				} else {
					setError(
						(result.type === 'failure' || result.type === 'success') &&
							typeof result.data?.error === 'string'
							? result.data.error
							: 'Could not save. Please try again.'
					);
				}
				await update({ reset: false });
				setBusy(false);
			};
		};

	const signIn = async () => {
		passkeyError = null;
		await authClient.signIn.social({
			provider: 'google'
		});
	};

	const signInWithPasskey = async () => {
		if (isSigningInWithPasskey) return;
		passkeyError = null;
		isSigningInWithPasskey = true;
		try {
			const result = await performPasskeySignIn(() => authClient.signIn.passkey());
			if (result.ok) {
				await invalidateAll();
			} else {
				passkeyError = result.error;
			}
		} finally {
			isSigningInWithPasskey = false;
		}
	};

	const steps = [
		{
			title: 'Name your routes',
			body: 'Add each way you could go, like "To work via 6th South" and "To work via 4th South".'
		},
		{
			title: 'Time your trips',
			body: 'Tap Start when the routes split, and Stop when you arrive. Your location is logged so you can see the path later.'
		},
		{
			title: 'Let the averages decide',
			body: 'After a few trips each, routes are ranked side by side so you can see which one actually wins.'
		}
	];
</script>

<svelte:head>
	<title>Which Route Is Faster</title>
	<meta
		name="description"
		content="Helping you figure out which route is faster, the most boring way possible"
	/>
	<meta property="og:title" content="Which Route Is Faster" />
	<meta
		property="og:description"
		content="Helping you figure out which route is faster, the most boring way possible"
	/>
	<meta property="og:url" content="https://www.whichrouteisfaster.com/" />
</svelte:head>

{#if page.data.session}
	{#if routes.length === 0 && groups.length === 0}
		<section class="mx-auto grid max-w-2xl gap-6">
			<div
				class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:inset-ring dark:inset-ring-white/5"
			>
				<h1 class="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
					Add your first route
				</h1>
				<p class="mt-2 text-slate-600 dark:text-slate-400">
					Think of a trip you make often, and one way you could take. You'll add the alternatives
					next.
				</p>
				<div class="mt-6">
					<form
						method="POST"
						action="?/postRoute"
						use:enhance={submitName(
							'routeName',
							() => newRouteName,
							(busy) => (isCreatingRoute = busy),
							() => (newRouteName = ''),
							(err) => (createRouteError = err)
						)}
						class="grid gap-2"
					>
						<label
							for="new-route-name"
							class="text-sm font-medium text-slate-700 dark:text-slate-300"
						>
							Route name
						</label>
						<div class="flex min-w-0 gap-2">
							<input
								id="new-route-name"
								name="routeName"
								type="text"
								maxlength="100"
								placeholder="e.g. To work via 6th South"
								bind:value={newRouteName}
								oninput={() => (createRouteError = '')}
								class="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-3 text-base outline-none placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-400 dark:focus:ring-teal-500/30"
							/>
							<button
								type="submit"
								class="shrink-0 rounded-lg bg-slate-900 px-4 font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
								disabled={isCreatingRoute || !newRouteName.trim()}
							>
								Add route
							</button>
						</div>
						{#if createRouteError}
							<p class="text-sm font-medium text-red-700 dark:text-red-400" role="alert">
								{createRouteError}
							</p>
						{/if}
					</form>
				</div>
			</div>

			<ol class="grid gap-4 sm:grid-cols-3">
				{#each steps as step, i (step.title)}
					<li
						class="rounded-2xl border border-slate-200 bg-white/60 p-4 dark:border-slate-800 dark:bg-slate-900/60 dark:inset-ring dark:inset-ring-white/5"
					>
						<span
							class="flex size-7 items-center justify-center rounded-full bg-teal-100 text-sm font-semibold text-teal-800 dark:bg-teal-500/15 dark:text-teal-300"
						>
							{i + 1}
						</span>
						<h3 class="mt-3 font-semibold text-slate-900 dark:text-slate-100">{step.title}</h3>
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">{step.body}</p>
					</li>
				{/each}
			</ol>
		</section>
	{:else if driveNow && driveOptions.length > 0}
		<DriveNow
			options={driveOptions}
			selection={driveNow}
			onselect={selectDriveStep}
			onback={backDriveNow}
			onexit={exitDriveNow}
		/>
	{:else}
		<div class="grid gap-6">
			<h1 class="sr-only">Your commute routes</h1>
			{#if driveOptions.length > 0}
				<button
					type="button"
					class="flex min-h-20 w-full items-center gap-4 rounded-2xl bg-teal-700 px-5 py-4 text-left text-white shadow-sm transition hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 active:scale-[0.99] sm:px-6 dark:shadow-none dark:hover:bg-teal-600 dark:focus-visible:outline-teal-400"
					bind:this={driveNowButton}
					onclick={openDriveNow}
				>
					<svg class="size-8 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
						<path
							d="M6.3 2.84A1.5 1.5 0 0 0 4 4.11v11.78a1.5 1.5 0 0 0 2.3 1.27l9.344-5.891a1.5 1.5 0 0 0 0-2.538L6.3 2.841Z"
						/>
					</svg>
					<span class="min-w-0 flex-1">
						<span class="block text-2xl font-bold tracking-tight">Drive now</span>
						<span class="block text-sm text-teal-50">Pick a route and start the timer</span>
					</span>
				</button>
			{/if}

			{#each groups as group (group.id)}
				<RouteGroup {group} allGroups={groups} />
			{/each}

			{#if routes.length > 0 || groups.length === 0}
				<RouteSection
					sectionId="ungrouped"
					{routes}
					{groups}
					addRouteLabel={groups.length > 0 ? 'Add a route without a group' : 'Add another route'}
				>
					{#snippet heading()}{groups.length > 0 ? 'Other routes' : 'Your routes'}{/snippet}
				</RouteSection>
			{/if}

			<section
				class="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900 dark:inset-ring dark:inset-ring-white/5"
				aria-labelledby="new-group-heading"
			>
				<div>
					<h2 id="new-group-heading" class="font-semibold text-slate-900 dark:text-slate-100">
						New group
					</h2>
					<p class="text-sm text-slate-600 dark:text-slate-400">
						Groups keep alternatives for the same trip together, like "Morning commute" or "Home
						from the gym", so each trip gets its own comparison.
					</p>
				</div>
				<form
					method="POST"
					action="?/createGroup"
					use:enhance={submitName(
						'name',
						() => newGroupName,
						(busy) => (isCreatingGroup = busy),
						() => (newGroupName = ''),
						(err) => (createGroupError = err)
					)}
					class="flex gap-2"
				>
					<label for="new-group-name" class="sr-only">Group name</label>
					<input
						id="new-group-name"
						name="name"
						type="text"
						maxlength="100"
						placeholder="Group name"
						bind:value={newGroupName}
						oninput={() => (createGroupError = '')}
						class="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-400 dark:focus:ring-teal-500/30"
					/>
					<button
						type="submit"
						class="shrink-0 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
						disabled={isCreatingGroup || !newGroupName.trim()}
					>
						Create group
					</button>
				</form>
				{#if createGroupError}
					<p class="text-sm font-medium text-red-700 dark:text-red-400" role="alert">
						{createGroupError}
					</p>
				{/if}
			</section>
		</div>
	{/if}
{:else}
	<div class="grid gap-16 sm:gap-24">
		<section class="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
			<div>
				<h1
					class="text-4xl font-bold tracking-tight text-balance text-slate-900 sm:text-5xl dark:text-slate-100"
				>
					Stop guessing which way is faster.
				</h1>
				<p class="mt-4 max-w-xl text-lg text-pretty text-slate-600 dark:text-slate-400">
					Time the routes you actually drive, and let the averages settle it. It's just saveable
					timers — the most boring, most honest way to find your fastest commute.
				</p>
				<div class="mt-8 flex flex-wrap items-center gap-3">
					<button
						type="button"
						class="inline-flex items-center gap-3 rounded-xl bg-slate-900 px-6 py-3.5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:shadow-none dark:hover:bg-white"
						onclick={signIn}
					>
						<svg class="size-5 rounded-sm bg-white p-0.5" viewBox="0 0 24 24" aria-hidden="true">
							<path
								fill="#4285F4"
								d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
							/>
							<path
								fill="#34A853"
								d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
							/>
							<path
								fill="#FBBC05"
								d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
							/>
							<path
								fill="#EA4335"
								d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
							/>
						</svg>
						Sign in with Google to start
					</button>
					{#if passkeySupported}
						<button
							type="button"
							class="inline-flex items-center gap-2.5 rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-base font-semibold text-slate-800 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:shadow-none dark:hover:bg-slate-800"
							onclick={signInWithPasskey}
							disabled={isSigningInWithPasskey}
						>
							<svg
								class="size-5 text-slate-600 dark:text-slate-400"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<circle cx="7.5" cy="15.5" r="5.5" />
								<path d="m21 2-9.6 9.6" />
								<path d="m15.5 7.5 3 3L22 7l-3-3" />
							</svg>
							{isSigningInWithPasskey ? 'Signing in…' : 'Sign in with passkey'}
						</button>
					{/if}
				</div>
				{#if passkeyError}
					<p
						role="alert"
						class="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
					>
						{passkeyError}
					</p>
				{/if}
			</div>
			<picture class="mx-auto w-full max-w-sm">
				<source srcset={whichRouteIsFasterDark} media="(prefers-color-scheme: dark)" />
				<img class="w-full" src={whichRouteIsFaster} alt="A car choosing between two routes" />
			</picture>
		</section>

		<section aria-labelledby="how-it-works">
			<h2
				id="how-it-works"
				class="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
			>
				How it works
			</h2>
			<ol class="mt-6 grid gap-4 md:grid-cols-3">
				{#each steps as step, i (step.title)}
					<li
						class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:inset-ring dark:inset-ring-white/5"
					>
						<span
							class="flex size-8 items-center justify-center rounded-full bg-teal-100 font-semibold text-teal-800 dark:bg-teal-500/15 dark:text-teal-300"
						>
							{i + 1}
						</span>
						<h3 class="mt-4 font-semibold text-slate-900 dark:text-slate-100">{step.title}</h3>
						<p class="mt-1 text-slate-600 dark:text-slate-400">{step.body}</p>
					</li>
				{/each}
			</ol>
		</section>

		<figure class="mx-auto max-w-3xl">
			<a
				href={whichRouteIsFasterScreenshot}
				target="_blank"
				rel="external noopener noreferrer"
				class="block overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:hidden"
			>
				<img
					src={whichRouteIsFasterScreenshot}
					alt="Screenshot of the app showing two routes with their trip times"
					class="rounded-xl"
					loading="lazy"
				/>
			</a>
			<a
				href={whichRouteIsFasterScreenshotDark}
				target="_blank"
				rel="external noopener noreferrer"
				class="hidden overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 p-2 inset-ring inset-ring-white/5 dark:block"
			>
				<img
					src={whichRouteIsFasterScreenshotDark}
					alt="Screenshot of the app showing two routes with their trip times"
					class="rounded-xl"
					loading="lazy"
				/>
			</a>
			<figcaption class="mt-3 text-center text-sm text-slate-500 dark:text-slate-400">
				Two routes, a handful of trips each, and a clear winner.
			</figcaption>
		</figure>
	</div>
{/if}
