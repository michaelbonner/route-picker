/**
 * @vitest-environment happy-dom
 */

import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tripTimers } from '#lib/trip-timer.svelte.js';
import ActiveTripBar from './ActiveTripBar.svelte';

vi.mock('$app/state', () => ({
	page: { state: {} }
}));
vi.mock('svelte/transition', () => ({
	fly: () => ({ duration: 0 })
}));

describe('ActiveTripBar', () => {
	let user: ReturnType<typeof userEvent.setup>;

	beforeEach(() => {
		user = userEvent.setup();
	});

	afterEach(() => {
		for (const trip of [...tripTimers.trips]) {
			tripTimers.discard(trip.routeId);
		}
	});

	it('displays save errors inline for stopped trips', () => {
		tripTimers.start(10, 'Via 6th South', null);
		tripTimers.stop(10);
		tripTimers.errors[10] = "Couldn't save this trip. It's kept here — try again.";

		render(ActiveTripBar);

		expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save this trip");
	});

	it('allows resuming a stopped trip from the bar', async () => {
		tripTimers.start(10, 'Via 6th South', null);
		tripTimers.stop(10);

		render(ActiveTripBar);

		await user.click(screen.getByRole('button', { name: 'Resume' }));
		expect(tripTimers.get(10)?.endTime).toBeNull();
	});

	it('dispatches reveal-route when clicking a trip route link', async () => {
		tripTimers.start(10, 'Via 6th South', null);
		const listener = vi.fn();
		window.addEventListener('route-picker:reveal-route', listener);

		render(ActiveTripBar);

		await user.click(screen.getByRole('link', { name: /via 6th south/i }));
		expect(listener).toHaveBeenCalledOnce();
		expect((listener.mock.calls[0][0] as CustomEvent).detail).toEqual({ routeId: 10 });

		window.removeEventListener('route-picker:reveal-route', listener);
	});
});
