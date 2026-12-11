/**
 * @vitest-environment happy-dom
 */

import type { Route, Trip } from '#lib/server/db/schema.js';
import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { postAction } from '#lib/actions.js';
import RouteCard from './RouteCard.svelte';

vi.mock('#lib/components/StopPinMap.svelte');
vi.mock('#lib/actions.js', () => ({ postAction: vi.fn() }));

const makeRoute = (overrides: Partial<Route> = {}): Route & { trips: Trip[] } => ({
	id: 1,
	name: 'Test Route',
	stopLatitude: null,
	stopLongitude: null,
	stopRadius: 30,
	userId: '1',
	routeGroupId: null,
	createdAt: new Date(),
	updatedAt: new Date(),
	trips: [],
	...overrides
});

describe('RouteCard auto-stop pin', () => {
	let user: ReturnType<typeof userEvent.setup>;

	beforeEach(() => {
		vi.mocked(postAction).mockReset().mockResolvedValue(true);
		user = userEvent.setup();
	});

	afterEach(() => {
		document.body.innerHTML = '';
	});

	it('moves the pin on the map after the save succeeds', async () => {
		render(RouteCard, { route: makeRoute({ stopLatitude: 40, stopLongitude: -111 }) });

		await user.click(screen.getByRole('button', { name: 'Move pin' }));
		expect(screen.getByTestId('stop-pin-map')).toHaveTextContent('40,-111 @ 30 m');

		await user.click(screen.getByRole('button', { name: 'Select test point' }));

		await waitFor(() =>
			expect(screen.getByTestId('stop-pin-map')).toHaveTextContent('40.5,-111.9 @ 30 m')
		);
		expect(postAction).toHaveBeenCalledWith('setStopPin', {
			routeId: 1,
			latitude: 40.5,
			longitude: -111.9,
			radius: 30
		});
	});

	it('updates the radius after the save succeeds', async () => {
		render(RouteCard, { route: makeRoute({ stopLatitude: 40, stopLongitude: -111 }) });

		await user.click(screen.getByRole('button', { name: 'Move pin' }));
		await user.click(screen.getByRole('button', { name: '50 m' }));

		await waitFor(() =>
			expect(screen.getByRole('button', { name: '50 m' })).toHaveAttribute('aria-pressed', 'true')
		);
		expect(screen.getByRole('button', { name: '30 m' })).toHaveAttribute('aria-pressed', 'false');
		expect(screen.getByTestId('stop-pin-map')).toHaveTextContent('40,-111 @ 50 m');
		expect(screen.getByText('Pin set (50 m radius) for new trips')).toBeInTheDocument();
	});

	it('removes the pin after the save succeeds', async () => {
		render(RouteCard, { route: makeRoute({ stopLatitude: 40, stopLongitude: -111 }) });

		await user.click(screen.getByRole('button', { name: 'Move pin' }));
		await user.click(screen.getByRole('button', { name: 'Remove stop pin' }));

		await waitFor(() => expect(screen.getByTestId('stop-pin-map')).toHaveTextContent('no pin'));
	});

	it('keeps the old pin and shows an error when the save fails', async () => {
		vi.mocked(postAction).mockResolvedValue(false);
		render(RouteCard, { route: makeRoute({ stopLatitude: 40, stopLongitude: -111 }) });

		await user.click(screen.getByRole('button', { name: 'Move pin' }));
		await user.click(screen.getByRole('button', { name: 'Select test point' }));

		await waitFor(() =>
			expect(screen.getByRole('alert')).toHaveTextContent('Could not save the stop pin')
		);
		expect(screen.getByTestId('stop-pin-map')).toHaveTextContent('40,-111 @ 30 m');
	});
});
