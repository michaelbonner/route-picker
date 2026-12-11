<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { authClient } from '#lib/auth-client.js';
	import { isPasskeySupported, performPasskeySignIn } from '#lib/passkey.js';

	let isSigningInWithPasskey = $state(false);
	let passkeyError = $state<string | null>(null);
	let passkeySupported = $state(true);

	onMount(() => {
		passkeySupported = isPasskeySupported();
	});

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

	const signOut = async () => {
		await authClient.signOut();
		await invalidateAll();
	};

	const initial = $derived(
		(page.data.user?.name || page.data.user?.email || '?').trim().charAt(0).toUpperCase()
	);
	const isOnPasskeysPage = $derived(page.url.pathname === '/passkeys');
</script>

{#if page.data.session}
	<div class="flex shrink-0 items-center gap-2 sm:gap-3">
		<span class="hidden text-right text-sm leading-tight sm:block">
			<span class="block text-xs text-slate-500">Signed in as</span>
			<span class="block max-w-56 truncate font-medium text-slate-800">
				{page.data.user?.name || page.data.user?.email}
			</span>
		</span>
		<span
			class="hidden size-9 items-center justify-center rounded-full bg-teal-100 font-semibold text-teal-800 sm:flex"
			title={page.data.user?.email}
			aria-hidden="true"
		>
			{initial}
		</span>
		<a
			href={resolve('/passkeys')}
			aria-current={isOnPasskeysPage ? 'page' : undefined}
			class="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm {isOnPasskeysPage
				? 'border-teal-300 bg-teal-50 text-teal-900'
				: 'border-slate-300 text-slate-700 hover:bg-slate-50'}"
		>
			Passkeys
		</a>
		<button
			class="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:px-3 sm:text-sm"
			onclick={signOut}
			type="button"
		>
			Sign out
		</button>
	</div>
{:else}
	<div class="flex shrink-0 flex-col items-end gap-1">
		<div class="flex items-center gap-2">
			{#if passkeySupported}
				<button
					class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40"
					onclick={signInWithPasskey}
					disabled={isSigningInWithPasskey}
					type="button"
				>
					<svg
						class="size-4 text-slate-500"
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
					<span class="hidden sm:inline">
						{isSigningInWithPasskey ? 'Signing in…' : 'Passkey'}
					</span>
					<span class="sr-only sm:hidden">Sign in with passkey</span>
				</button>
			{/if}
			<button
				class="shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
				onclick={signIn}
				type="button"
			>
				Sign in
			</button>
		</div>
		{#if passkeyError}
			<p role="alert" class="max-w-64 text-right text-xs text-red-700">
				{passkeyError}
			</p>
		{/if}
	</div>
{/if}
