import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import AccountMenu from './AccountMenu.svelte';

vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));

type Props = { name: string | null; email: string | null; isOnPasskeysPage: boolean };

const setup = (props: Partial<Props> = {}) => {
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
		expect(screen.getByRole('menu')).toBeInTheDocument();
		expect(screen.getByText('ada@example.com')).toBeInTheDocument();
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

	it('wires aria-controls and aria-labelledby only while open', async () => {
		const { user, trigger } = setup();
		expect(trigger).not.toHaveAttribute('aria-controls');
		await user.click(trigger);
		const menu = screen.getByRole('menu');
		expect(trigger).toHaveAttribute('aria-controls', menu.id);
		expect(menu).toHaveAttribute('aria-labelledby', trigger.id);
		expect(menu).not.toHaveTextContent('Signed in as');
	});

	it('closes when the trigger is clicked again', async () => {
		const { user, trigger } = setup();
		await user.click(trigger);
		await user.click(trigger);
		expect(screen.queryByRole('menu')).toBeNull();
		expect(trigger).toHaveAttribute('aria-expanded', 'false');
	});

	it.each(['{Enter}', ' '])('opens with %s and focuses the first item', async (key) => {
		const { user, trigger } = setup();
		trigger.focus();
		await user.keyboard(key);
		expect(screen.getByRole('menu')).toBeInTheDocument();
		expect(screen.getByRole('menuitem', { name: 'Passkeys' })).toHaveFocus();
	});

	it('opens with ArrowUp on the last item, wraps upward, and Home goes to the first', async () => {
		const { user, trigger } = setup();
		trigger.focus();
		await user.keyboard('{ArrowUp}');
		expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus();
		await user.keyboard('{ArrowUp}');
		expect(screen.getByRole('menuitem', { name: 'Passkeys' })).toHaveFocus();
		await user.keyboard('{ArrowUp}');
		expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus();
		await user.keyboard('{Home}');
		expect(screen.getByRole('menuitem', { name: 'Passkeys' })).toHaveFocus();
	});

	it('ArrowUp from the popover container focuses the last item', async () => {
		const { user, trigger } = setup();
		await user.click(trigger);
		await user.click(screen.getByText('Signed in as'));
		await user.keyboard('{ArrowUp}');
		expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus();
	});

	it('closes on Tab', async () => {
		const { user, trigger } = setup();
		trigger.focus();
		await user.keyboard('{ArrowDown}');
		await user.tab();
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('activates Passkeys with Space and closes', async () => {
		const { user, trigger } = setup();
		trigger.focus();
		await user.keyboard('{ArrowDown}');
		const link = screen.getByRole('menuitem', { name: 'Passkeys' });
		const onClick = vi.fn((event: Event) => event.preventDefault());
		link.addEventListener('click', onClick);
		await user.keyboard(' ');
		expect(onClick).toHaveBeenCalledOnce();
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('falls back to email when the name is blank and does not repeat it', async () => {
		const user = userEvent.setup();
		render(AccountMenu, { props: { name: '  ', email: 'ada@example.com', onSignOut: vi.fn() } });
		const trigger = screen.getByRole('button', { expanded: false });
		await user.click(trigger);
		expect(screen.getAllByText('ada@example.com')).toHaveLength(2);
		expect(screen.getByText('A', { selector: 'span' })).toBeInTheDocument();
	});

	it('shows a generic label when there is no name or email', () => {
		render(AccountMenu, { props: { name: null, email: null, onSignOut: vi.fn() } });
		expect(screen.getByRole('button', { name: /Account menu for Account/ })).toBeInTheDocument();
	});
});
