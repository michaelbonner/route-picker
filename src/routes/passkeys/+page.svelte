<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { authClient } from '#lib/auth-client.js';
	import {
		formatPasskeyError,
		getPasskeyDisplayName,
		isFreshSessionError,
		isPasskeySupported
	} from '#lib/passkey.js';
	import { format } from 'date-fns';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	const { data }: Props = $props();
	const passkeys = $derived(data.passkeys);

	let passkeyName = $state('');
	let isAdding = $state(false);
	let errorMessage = $state<string | null>(null);
	let needsFreshSession = $state(false);
	let statusMessage = $state<string | null>(null);

	let editingId = $state<string | null>(null);
	let editingName = $state('');
	let isSavingRename = $state(false);

	let confirmingDeleteId = $state<string | null>(null);
	let deletingId = $state<string | null>(null);

	let supported = $state(true);

	onMount(() => {
		supported = isPasskeySupported();
	});

	const focusById = async (elementId: string) => {
		await tick();
		document.getElementById(elementId)?.focus();
	};

	const reSignIn = async () => {
		await authClient.signIn.social({
			provider: 'google',
			callbackURL: '/passkeys'
		});
	};

	const handleAddPasskey = async (event: SubmitEvent) => {
		event.preventDefault();
		if (isAdding) return;

		errorMessage = null;
		needsFreshSession = false;
		statusMessage = null;

		if (!isPasskeySupported()) {
			errorMessage = 'Passkeys are not supported in this browser.';
			return;
		}

		isAdding = true;
		try {
			const trimmedName = passkeyName.trim();
			const { error } = await authClient.passkey.addPasskey(
				trimmedName ? { name: trimmedName } : undefined
			);

			if (error) {
				needsFreshSession = isFreshSessionError('code' in error ? error.code : undefined);
				errorMessage = formatPasskeyError(error, 'Could not add passkey. Please try again.');
				return;
			}

			passkeyName = '';
			statusMessage = 'Passkey added.';
			await invalidateAll();
		} catch (err) {
			errorMessage =
				err instanceof Error ? err.message : 'Could not add passkey. Please try again.';
		} finally {
			isAdding = false;
		}
	};

	const startRename = (id: string, currentName: string | null) => {
		editingId = id;
		editingName = currentName ?? '';
		confirmingDeleteId = null;
		errorMessage = null;
		needsFreshSession = false;
		statusMessage = null;
		void focusById(`rename-passkey-${id}`);
	};

	const cancelRename = (id: string) => {
		editingId = null;
		editingName = '';
		void focusById(`rename-trigger-${id}`);
	};

	const handleRename = async (event: SubmitEvent, id: string) => {
		event.preventDefault();
		const trimmed = editingName.trim();
		if (!trimmed || isSavingRename) return;

		isSavingRename = true;
		errorMessage = null;
		needsFreshSession = false;
		statusMessage = null;

		try {
			const { error } = await authClient.passkey.updatePasskey({ id, name: trimmed });
			if (error) {
				errorMessage = formatPasskeyError(error, 'Could not rename passkey. Please try again.');
				return;
			}

			editingId = null;
			editingName = '';
			statusMessage = 'Passkey renamed.';
			await invalidateAll();
		} catch (err) {
			errorMessage =
				err instanceof Error ? err.message : 'Could not rename passkey. Please try again.';
		} finally {
			isSavingRename = false;
		}
	};

	const startDeleteConfirm = (id: string) => {
		confirmingDeleteId = id;
		editingId = null;
		void focusById(`confirm-remove-${id}`);
	};

	const cancelDeleteConfirm = (id: string) => {
		confirmingDeleteId = null;
		void focusById(`remove-trigger-${id}`);
	};

	const handleDelete = async (id: string) => {
		if (deletingId) return;

		deletingId = id;
		errorMessage = null;
		needsFreshSession = false;
		statusMessage = null;

		try {
			const { error } = await authClient.passkey.deletePasskey({ id });
			if (error) {
				errorMessage = formatPasskeyError(error, 'Could not remove passkey. Please try again.');
				return;
			}

			confirmingDeleteId = null;
			statusMessage = 'Passkey removed.';
			await invalidateAll();
		} catch (err) {
			errorMessage =
				err instanceof Error ? err.message : 'Could not remove passkey. Please try again.';
		} finally {
			deletingId = null;
		}
	};
</script>

<svelte:head>
	<title>Passkeys | Which Route Is Faster</title>
</svelte:head>

<div class="mx-auto grid max-w-2xl gap-6">
	<div>
		<a
			href={resolve('/')}
			class="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
		>
			<span aria-hidden="true">&larr;</span>
			Back to routes
		</a>
		<h1 class="mt-3 text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
			Passkeys
		</h1>
		<p class="mt-2 text-slate-600 dark:text-slate-400">
			Sign in faster with Touch ID, Face ID, or your password manager without going through Google
			each time.
		</p>
	</div>

	{#if errorMessage}
		<div
			role="alert"
			class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
		>
			<span>{errorMessage}</span>
			{#if needsFreshSession}
				<button
					type="button"
					onclick={reSignIn}
					class="shrink-0 rounded-lg bg-red-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-900 dark:bg-red-700 dark:hover:bg-red-600"
				>
					Sign in again
				</button>
			{/if}
		</div>
	{/if}

	{#if statusMessage}
		<div
			role="status"
			class="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900 dark:border-teal-500/30 dark:bg-teal-950/50 dark:text-teal-200"
		>
			{statusMessage}
		</div>
	{/if}

	<section
		class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:inset-ring dark:inset-ring-white/5"
	>
		<h2 class="text-lg font-semibold text-slate-900 dark:text-slate-100">Add a passkey</h2>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
			Give it a label so you can tell devices apart later (optional).
		</p>

		{#if !supported}
			<p
				class="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200"
			>
				This browser doesn't support passkeys. Try a modern browser with WebAuthn support.
			</p>
		{:else}
			<form onsubmit={handleAddPasskey} class="mt-4 flex flex-col gap-2 sm:flex-row">
				<label for="passkey-name" class="sr-only">Passkey name (optional)</label>
				<input
					id="passkey-name"
					name="name"
					type="text"
					maxlength="100"
					placeholder="e.g. MacBook Pro, iPhone"
					bind:value={passkeyName}
					disabled={isAdding}
					class="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-200 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-400 dark:focus:ring-teal-500/30"
				/>
				<button
					type="submit"
					disabled={isAdding}
					class="shrink-0 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
				>
					{isAdding ? 'Adding…' : 'Add passkey'}
				</button>
			</form>
		{/if}
	</section>

	<section
		class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:inset-ring dark:inset-ring-white/5"
	>
		<h2 class="text-lg font-semibold text-slate-900 dark:text-slate-100">Your passkeys</h2>

		{#if passkeys.length === 0}
			<p class="mt-3 text-sm text-slate-600 dark:text-slate-400">
				No passkeys registered yet. Add one above to sign in without Google.
			</p>
		{:else}
			<ul class="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
				{#each passkeys as item (item.id)}
					{@const displayName = getPasskeyDisplayName(item)}
					<li class="py-4 first:pt-0 last:pb-0">
						{#if editingId === item.id}
							<form
								onsubmit={(e) => handleRename(e, item.id)}
								class="flex flex-col gap-2 sm:flex-row sm:items-center"
							>
								<label for={`rename-passkey-${item.id}`} class="sr-only">New passkey name</label>
								<input
									id={`rename-passkey-${item.id}`}
									type="text"
									maxlength="100"
									placeholder={item.authenticatorName ?? 'Passkey name'}
									bind:value={editingName}
									disabled={isSavingRename}
									onkeydown={(e) => {
										if (e.key === 'Escape') cancelRename(item.id);
									}}
									class="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-400 dark:focus:ring-teal-500/30"
								/>
								<div class="flex shrink-0 items-center gap-2">
									<button
										type="submit"
										disabled={isSavingRename || !editingName.trim()}
										class="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
									>
										{isSavingRename ? 'Saving…' : 'Save'}
									</button>
									<button
										type="button"
										onclick={() => cancelRename(item.id)}
										disabled={isSavingRename}
										class="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
									>
										Cancel
									</button>
								</div>
							</form>
						{:else}
							<div class="flex flex-wrap items-center justify-between gap-3">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<p class="truncate font-medium text-slate-900 dark:text-slate-100">
											{displayName}
										</p>
										{#if item.backedUp}
											<span
												class="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800 dark:bg-teal-500/15 dark:text-teal-300"
											>
												Synced
											</span>
										{:else}
											<span
												class="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
											>
												This device
											</span>
										{/if}
									</div>
									<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
										{#if item.name?.trim() && item.authenticatorName && item.authenticatorName !== item.name.trim()}
											{item.authenticatorName} &middot;
										{/if}
										{#if item.createdAt}
											Added {format(new Date(item.createdAt), 'MMM d, yyyy')}
										{:else}
											Registered passkey
										{/if}
									</p>
								</div>

								<div class="flex shrink-0 items-center gap-2">
									{#if confirmingDeleteId === item.id}
										<button
											id={`confirm-remove-${item.id}`}
											type="button"
											onclick={() => handleDelete(item.id)}
											disabled={deletingId === item.id}
											class="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
										>
											{deletingId === item.id ? 'Removing…' : 'Confirm remove'}
										</button>
										<button
											type="button"
											onclick={() => cancelDeleteConfirm(item.id)}
											disabled={deletingId === item.id}
											class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
										>
											Cancel
										</button>
									{:else}
										<button
											id={`rename-trigger-${item.id}`}
											type="button"
											onclick={() => startRename(item.id, item.name)}
											class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
										>
											Rename
										</button>
										<button
											id={`remove-trigger-${item.id}`}
											type="button"
											onclick={() => startDeleteConfirm(item.id)}
											class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:border-red-200 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:border-red-500/30 dark:hover:bg-red-950/50"
										>
											Remove
										</button>
									{/if}
								</div>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>
