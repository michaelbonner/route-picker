<script lang="ts">
	import { enhance, type ActionResult } from '$app/forms';
	import RouteSection from './RouteSection.svelte';
	import type { RouteGroup, Route, Trip } from '#lib/server/db/schema.js';

	interface Props {
		group: RouteGroup & {
			routes: (Route & { trips: Trip[] })[];
		};
		allGroups: RouteGroup[];
	}

	const { group, allGroups }: Props = $props();

	// Inline editing state management
	let isEditing = $state(false);
	let editingName = $state('');
	let optimisticName = $state<string | null>(null);
	let isSubmitting = $state(false);
	let editError = $state('');
	let editInput = $state<HTMLInputElement>();

	let confirmingDelete = $state(false);
	let isDeleting = $state(false);
	let deleteError = $state('');

	const displayName = $derived(optimisticName ?? group.name);

	$effect(() => {
		if (optimisticName !== null && group.name === optimisticName) {
			optimisticName = null;
		}
	});

	const startEdit = () => {
		isEditing = true;
		confirmingDelete = false;
		editingName = displayName;
		editError = '';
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
	};

	const handleKeydown = (event: KeyboardEvent) => {
		if (event.key === 'Escape') {
			event.preventDefault();
			cancelEdit();
		}
	};

	const handleFormSubmit = ({ formData, cancel }: { formData: FormData; cancel: () => void }) => {
		const trimmedName = editingName.trim();
		if (!trimmedName) {
			editError = 'Group name cannot be empty.';
			cancel();
			return;
		}

		formData.set('name', trimmedName);
		optimisticName = trimmedName;
		isSubmitting = true;
		editError = '';

		return async ({ result, update }: { result: ActionResult; update: () => Promise<void> }) => {
			if (result.type === 'success') {
				isEditing = false;
				await update();
			} else {
				optimisticName = null;
				editError =
					result.type === 'failure' && typeof result.data?.error === 'string'
						? result.data.error
						: 'Could not rename group. Try again.';
			}
			isSubmitting = false;
		};
	};

	const handleDeleteSubmit = () => {
		isDeleting = true;
		deleteError = '';

		return async ({ result, update }: { result: ActionResult; update: () => Promise<void> }) => {
			if (result.type === 'success') {
				confirmingDelete = false;
				await update();
			} else {
				deleteError =
					result.type === 'failure' && typeof result.data?.error === 'string'
						? result.data.error
						: 'Could not delete group. Try again.';
			}
			isDeleting = false;
		};
	};
</script>

{#snippet editor()}
	<form
		method="POST"
		action="?/updateGroupName"
		use:enhance={handleFormSubmit}
		class="grid gap-1.5"
	>
		<div class="flex gap-2">
			<input type="hidden" name="id" value={group.id} />
			<label class="sr-only" for="group-{group.id}-name">Group name</label>
			<input
				id="group-{group.id}-name"
				type="text"
				name="name"
				bind:value={editingName}
				onkeydown={handleKeydown}
				class="min-w-0 flex-1 rounded-lg border bg-white px-2.5 py-1 text-lg font-semibold outline-none focus:ring-2 dark:bg-slate-950 dark:text-slate-100 {editError
					? 'border-red-500 focus:ring-red-200 dark:focus:ring-red-500/30'
					: 'border-teal-500 focus:ring-teal-200 dark:border-teal-400 dark:focus:ring-teal-500/30'}"
				disabled={isSubmitting}
				bind:this={editInput}
				maxlength="100"
				required
			/>
			<button
				type="submit"
				class="rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
				disabled={isSubmitting}
			>
				Save
			</button>
			<button
				type="button"
				class="rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-200/60 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
				onclick={cancelEdit}
				disabled={isSubmitting}
			>
				Cancel
			</button>
		</div>
		{#if editError}
			<p class="text-xs font-medium text-red-700 dark:text-red-400" role="alert">{editError}</p>
		{/if}
	</form>
{/snippet}

{#snippet banner()}
	{#if confirmingDelete}
		<div
			class="mx-2 mb-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-950 sm:mx-3 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
			role="group"
			aria-label="Confirm deleting group {displayName}"
		>
			<p class="font-medium">
				Delete "{displayName}"? Its routes and trips are kept and moved out of the group.
			</p>
			<form
				method="POST"
				action="?/deleteGroup"
				use:enhance={handleDeleteSubmit}
				class="mt-2.5 flex items-center gap-2"
			>
				<input type="hidden" name="id" value={group.id} />
				<button
					type="submit"
					class="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
					disabled={isDeleting}
				>
					{isDeleting ? 'Deleting…' : 'Delete group'}
				</button>
				<button
					type="button"
					class="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
					onclick={() => {
						confirmingDelete = false;
						deleteError = '';
					}}
					disabled={isDeleting}
				>
					Cancel
				</button>
			</form>
			{#if deleteError}
				<p class="mt-2 text-xs font-medium text-red-700 dark:text-red-400" role="alert">
					{deleteError}
				</p>
			{/if}
		</div>
	{/if}
{/snippet}

<RouteSection
	sectionId="group-{group.id}"
	routes={group.routes}
	groups={allGroups}
	routeGroupId={group.id}
	addRouteLabel="Add a route to {displayName}"
	headingEditor={isEditing ? editor : undefined}
	headerBanner={confirmingDelete ? banner : undefined}
>
	{#snippet heading()}{displayName}{/snippet}

	{#snippet actions()}
		{#if !isEditing}
			<button
				type="button"
				onclick={startEdit}
				class="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
				aria-label="Rename group {displayName}"
				title="Rename group"
			>
				<svg class="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
					<path
						d="m5.433 13.917 1.262-3.155A4 4 0 0 1 7.58 9.42l6.92-6.918a2.121 2.121 0 0 1 3 3l-6.92 6.918c-.383.383-.84.685-1.343.886l-3.154 1.262a.5.5 0 0 1-.65-.65Z"
					/>
					<path
						d="M3.5 5.75c0-.69.56-1.25 1.25-1.25H10A.75.75 0 0 0 10 3H4.75A2.75 2.75 0 0 0 2 5.75v9.5A2.75 2.75 0 0 0 4.75 18h9.5A2.75 2.75 0 0 0 17 15.25V10a.75.75 0 0 0-1.5 0v5.25c0 .69-.56 1.25-1.25 1.25h-9.5c-.69 0-1.25-.56-1.25-1.25v-9.5Z"
					/>
				</svg>
			</button>

			<button
				type="button"
				class="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
				aria-label="Delete group {displayName}"
				aria-expanded={confirmingDelete}
				title="Delete group"
				onclick={() => {
					confirmingDelete = !confirmingDelete;
					deleteError = '';
				}}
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
	{/snippet}
</RouteSection>
