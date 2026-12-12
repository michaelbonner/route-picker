import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import AccountMenu from './AccountMenu.svelte';

vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));

const setup = (props: Partial<{ isOnPasskeysPage: boolean }> = {}) => {
	const onSignOut = vi.fn();
	const user = userEvent.setup();
	render(AccountMenu, {
		props: { name: 'Ada Lovelace', email: 'ada@example.com', onSignOut, ...props }
	});
	const trigger = screen.getByRole('button', { expanded: false });
	return { user, trigger, onSignOut };
};

describe('AccountMenu', () => {
	it('starts closed with the menu hidden', () => {
		const { trigger } = setup();
		expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
		expect(trigger).toHaveAttribute('aria-expanded', 'false');
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('opens on click and lists Passkeys and Sign out', async () => {
		const { user, trigger } = setup();
		await user.click(trigger);
		expect(trigger).toHaveAttribute('aria-expanded', 'true');
		const menu = screen.getByRole('menu');
		expect(menu).toHaveTextContent('ada@example.com');
		expect(screen.getByRole('menuitem', { name: 'Passkeys' })).toHaveAttribute('href', '/passkeys');
		expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument();
		expect(screen.getByRole('menuitem', { name: 'Passkeys' })).toHaveFocus();
	});

	it('supports arrow-key navigation and closes on Escape, returning focus', async () => {
		const { user, trigger } = setup();
		trigger.focus();
		await user.keyboard('{ArrowDown}');
		expect(screen.getByRole('menuitem', { name: 'Passkeys' })).toHaveFocus();
		await user.keyboard('{ArrowDown}');
		expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus();
		await user.keyboard('{ArrowDown}');
		expect(screen.getByRole('menuitem', { name: 'Passkeys' })).toHaveFocus();
		await user.keyboard('{End}');
		expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus();
		await user.keyboard('{Escape}');
		expect(screen.queryByRole('menu')).toBeNull();
		expect(trigger).toHaveFocus();
	});

	it('closes when clicking outside', async () => {
		const { user, trigger } = setup();
		await user.click(trigger);
		expect(screen.getByRole('menu')).toBeInTheDocument();
		await user.click(document.body);
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('calls onSignOut and closes when Sign out is chosen', async () => {
		const { user, trigger, onSignOut } = setup();
		await user.click(trigger);
		await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
		expect(onSignOut).toHaveBeenCalledOnce();
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('marks Passkeys as the current page', async () => {
		const { user, trigger } = setup({ isOnPasskeysPage: true });
		await user.click(trigger);
		expect(screen.getByRole('menuitem', { name: 'Passkeys' })).toHaveAttribute(
			'aria-current',
			'page'
		);
	});
});
