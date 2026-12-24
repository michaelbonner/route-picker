/**
 * @vitest-environment happy-dom
 */

import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { postAction } from '#lib/actions.js';
import { tripTimers } from '#lib/trip-timer.svelte.js';
import Timer from './Timer.svelte';

vi.mock('#lib/actions.js', () => ({ postAction: vi.fn() }));
vi.mock('$app/navigation', () => ({ refreshAll: vi.fn() }));

describe('Timer', () => {
	let user: ReturnType<typeof userEvent.setup>;

	beforeEach(() => {
		vi.mocked(postAction).mockReset().mockResolvedValue(true);
		user = userEvent.setup();
	});

	afterEach(() => {
		for (const trip of [...tripTimers.trips]) {
			tripTimers.discard(trip.routeId);
		}
		tripTimers.lastSaved = null;
	});

	it('allows resuming a stopped trip and resets hasLeftStopArea so auto-stop does not immediately re-fire', async () => {
		render(Timer, {
			routeId: 1,
			routeName: 'Via 6th South',
			stopPin: { latitude: 40.76, longitude: -111.89 }
		});

		await user.click(screen.getByRole('button', { name: /start trip/i }));
		expect(screen.getByText('Timing trip')).toBeInTheDocument();

		const runningTrip = tripTimers.get(1);
		if (runningTrip) runningTrip.hasLeftStopArea = true;

		await user.click(screen.getByRole('button', { name: /stop — i've arrived/i }));
		expect(screen.getByText('Trip finished — save it?')).toBeInTheDocument();

		await user.click(screen.getByRole('button', { name: 'Resume' }));
		expect(screen.getByText('Timing trip')).toBeInTheDocument();
		expect(tripTimers.get(1)?.endTime).toBeNull();
		expect(tripTimers.get(1)?.hasLeftStopArea).toBe(false);
	});

	it('uses inline two-step confirmation when discarding a trip', async () => {
		render(Timer, { routeId: 1, routeName: 'Via 6th South', stopPin: null });

		await user.click(screen.getByRole('button', { name: /start trip/i }));
		await user.click(screen.getByRole('button', { name: /stop — i've arrived/i }));
		await user.click(screen.getByRole('button', { name: 'Discard' }));

		expect(screen.getByRole('group', { name: /confirm discarding trip/i })).toHaveTextContent(
			'Discard this trip?'
		);

		await user.click(screen.getByRole('button', { name: 'Keep' }));
		expect(screen.getByText('Trip finished — save it?')).toBeInTheDocument();

		await user.click(screen.getByRole('button', { name: 'Discard' }));
		await user.click(screen.getByRole('button', { name: 'Discard trip' }));
		expect(tripTimers.get(1)).toBeUndefined();
		expect(screen.getByRole('button', { name: /start trip/i })).toBeInTheDocument();
	});

	it('prompts before starting a second simultaneous timer', async () => {
		tripTimers.start(1, 'Via 6th South', null);

		render(Timer, { routeId: 2, routeName: 'Via 4th South', stopPin: null });

		await user.click(screen.getByRole('button', { name: /start trip/i }));
		expect(
			screen.getByRole('group', { name: /confirm starting a second timer/i })
		).toHaveTextContent('Already timing Via 6th South.');

		await user.click(screen.getByRole('button', { name: /stop it & start this/i }));
		expect(tripTimers.get(1)?.endTime).not.toBeNull();
		expect(tripTimers.get(2)?.endTime).toBeNull();
	});

	it('shows an inline save confirmation on the card variant after saving', async () => {
		render(Timer, { routeId: 1, routeName: 'Via 6th South', stopPin: null, variant: 'card' });

		await user.click(screen.getByRole('button', { name: /start trip/i }));
		await user.click(screen.getByRole('button', { name: /stop — i've arrived/i }));
		await user.click(screen.getByRole('button', { name: 'Save trip' }));

		await waitFor(() => {
			expect(screen.getByRole('status')).toHaveTextContent('Trip saved');
		});
	});

	it('releases a wake lock immediately if the trip stops while the lock request is pending', async () => {
		let resolveLock!: (sentinel: WakeLockSentinel) => void;
		const release = vi.fn().mockResolvedValue(undefined);
		const request = vi.fn(
			() =>
				new Promise<WakeLockSentinel>((resolve) => {
					resolveLock = resolve;
				})
		);
		Object.defineProperty(navigator, 'wakeLock', {
			value: { request },
			configurable: true
		});

		tripTimers.start(5, 'Via 6th South', null);
		tripTimers.stop(5);

		resolveLock({
			released: false,
			type: 'screen',
			release,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			dispatchEvent: vi.fn(),
			onrelease: null
		} as unknown as WakeLockSentinel);

		await waitFor(() => {
			expect(release).toHaveBeenCalledOnce();
		});
		expect(tripTimers.wakeLockActive).toBe(false);
	});
});
