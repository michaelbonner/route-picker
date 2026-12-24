<script lang="ts">
	import { tick } from 'svelte';
	import { resolve } from '$app/paths';

	interface Props {
		name?: string | null;
		email?: string | null;
		isOnPasskeysPage?: boolean;
		onSignOut: () => void | Promise<void>;
	}

	const { name, email, isOnPasskeysPage = false, onSignOut }: Props = $props();

	const id = $props.id();
	const menuId = `account-menu-${id}`;
	const triggerId = `account-menu-trigger-${id}`;

	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();
	let trigger: HTMLButtonElement | undefined = $state();
	let menu: HTMLDivElement | undefined = $state();

	const trimmedName = $derived(name?.trim() ?? '');
	const trimmedEmail = $derived(email?.trim() ?? '');
	const displayName = $derived(trimmedName || trimmedEmail || 'Account');
	const showEmail = $derived(!!trimmedName && !!trimmedEmail && trimmedName !== trimmedEmail);
	const initial = $derived(displayName.trim().charAt(0).toUpperCase() || '?');

	const items = () => Array.from(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

	const focusItem = (index: number) => {
		const list = items();
		if (list.length === 0) return;
		list[(index + list.length) % list.length].focus();
	};

	const openMenu = async (focus: 'first' | 'last' = 'first') => {
		open = true;
		await tick();
		focusItem(focus === 'first' ? 0 : -1);
	};

	const closeMenu = (restoreFocus = true) => {
		if (!open) return;
		open = false;
		if (restoreFocus) trigger?.focus();
	};

	const onTriggerKeydown = (event: KeyboardEvent) => {
		if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			void openMenu('first');
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			void openMenu('last');
		}
	};

	const onMenuKeydown = (event: KeyboardEvent) => {
		const list = items();
		const current = list.indexOf(document.activeElement as HTMLElement);
		switch (event.key) {
			case 'ArrowDown':
				event.preventDefault();
				focusItem(current + 1);
				break;
			case 'ArrowUp':
				event.preventDefault();
				// current is -1 when focus is on the popover itself, so go to the last item
				focusItem(current <= 0 ? -1 : current - 1);
				break;
			case 'Home':
				event.preventDefault();
				focusItem(0);
				break;
			case 'End':
				event.preventDefault();
				focusItem(-1);
				break;
			case ' ':
				// Space activates a menuitem; links don't do this natively
				if (document.activeElement instanceof HTMLAnchorElement) {
					event.preventDefault();
					document.activeElement.click();
				}
				break;
			case 'Escape':
				event.preventDefault();
				closeMenu();
				break;
			case 'Tab':
				closeMenu(false);
				break;
		}
	};

	const onWindowPointerDown = (event: PointerEvent) => {
		if (open && root && !root.contains(event.target as Node)) closeMenu(false);
	};

	const signOut = async () => {
		closeMenu(false);
		await onSignOut();
	};
</script>

<svelte:window onpointerdown={onWindowPointerDown} />

<div class="relative shrink-0" bind:this={root}>
	<button
		bind:this={trigger}
		id={triggerId}
		type="button"
		class="flex items-center gap-2 rounded-full py-1 pr-2 pl-1 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600 aria-expanded:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-teal-400 dark:aria-expanded:bg-slate-800"
		aria-haspopup="menu"
		aria-expanded={open}
		aria-controls={open ? menuId : undefined}
		onclick={() => (open ? closeMenu() : openMenu())}
		onkeydown={onTriggerKeydown}
	>
		<span
			class="flex size-8 items-center justify-center rounded-full bg-teal-100 font-semibold text-teal-800 dark:bg-teal-500/15 dark:text-teal-300"
			aria-hidden="true"
		>
			{initial}
		</span>
		<span class="hidden max-w-40 truncate sm:block">{displayName}</span>
		<span class="sr-only sm:hidden">Account menu for {displayName}</span>
		<svg
			class="size-4 text-slate-500 transition-transform dark:text-slate-400 {open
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

	{#if open}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			tabindex="-1"
			class="absolute right-0 z-50 mt-2 w-60 max-w-[calc(100vw-2rem)] origin-top-right rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg ring-1 ring-black/5 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:shadow-none dark:ring-white/10"
			onkeydown={onMenuKeydown}
		>
			<div class="border-b border-slate-100 px-3 pt-1.5 pb-2.5 dark:border-slate-800">
				<p class="text-xs text-slate-500 dark:text-slate-400">Signed in as</p>
				<p class="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{displayName}</p>
				{#if showEmail}
					<p class="truncate text-xs text-slate-500 dark:text-slate-400">{trimmedEmail}</p>
				{/if}
			</div>
			<div bind:this={menu} id={menuId} role="menu" aria-labelledby={triggerId} class="pt-1.5">
				<a
					href={resolve('/passkeys')}
					role="menuitem"
					tabindex="-1"
					aria-current={isOnPasskeysPage ? 'page' : undefined}
					class="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-600 dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800 dark:focus-visible:outline-teal-400 {isOnPasskeysPage
						? 'font-semibold text-teal-900 dark:text-teal-300'
						: 'text-slate-700 dark:text-slate-200'}"
					onclick={() => closeMenu(isOnPasskeysPage)}
				>
					<svg
						class="size-4 text-slate-500 dark:text-slate-400"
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
					Passkeys
				</a>
				<button
					type="button"
					role="menuitem"
					tabindex="-1"
					class="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-600 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800 dark:focus-visible:outline-teal-400"
					onclick={signOut}
				>
					<svg
						class="size-4 text-slate-500 dark:text-slate-400"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
						<path d="m16 17 5-5-5-5" />
						<path d="M21 12H9" />
					</svg>
					Sign out
				</button>
			</div>
		</div>
	{/if}
</div>
