/**
 * @vitest-environment happy-dom
 */

import type { Route, Trip } from '#lib/server/db/schema.js';
import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { invalidateAll } from '$app/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { postAction } from '#lib/actions.js';
import RouteCard from './RouteCard.svelte';

vi.mock('#lib/components/StopPinMap.svelte');
vi.mock('#lib/actions.js', () => ({ postAction: vi.fn() }));
vi.mock('$app/navigation', () => ({ invalidateAll: vi.fn() }));

const makeRoute = (overrides: Partial<Route> = {}): Route & { trips: Trip[] } => ({
	id: 1,
	name: 'Test Route',
	stopLatitude: 40,
	stopLongitude: -111,
	stopRadius: 30,
	userId: '1',
	routeGroupId: null,
	createdAt: new Date(),
	updatedAt: new Date(),
	trips: [],
	...overrides
});

const mapText = () => screen.getByTestId('stop-pin-map');

describe('RouteCard auto-stop pin', () => {
	let user: ReturnType<typeof userEvent.setup>;

	beforeEach(() => {
		vi.mocked(postAction).mockReset().mockResolvedValue(true);
		vi.mocked(invalidateAll).mockReset().mockResolvedValue();
		user = userEvent.setup();
	});

	it('moves the pin on the map after the save succeeds', async () => {
		render(RouteCard, { route: makeRoute() });

		await user.click(screen.getByRole('button', { name: 'Move pin' }));
		expect(mapText()).toHaveTextContent('40,-111 @ 30 m');

		await user.click(screen.getByRole('button', { name: 'Select test point' }));

		await waitFor(() => expect(mapText()).toHaveTextContent('40.5,-111.9 @ 30 m'));
		expect(postAction).toHaveBeenCalledWith('setStopPin', {
			routeId: 1,
			latitude: 40.5,
			longitude: -111.9,
			radius: 30
		});
		expect(invalidateAll).toHaveBeenCalledOnce();
	});

	it('updates the radius after the save succeeds', async () => {
		render(RouteCard, { route: makeRoute() });

		await user.click(screen.getByRole('button', { name: 'Move pin' }));
		await user.click(screen.getByRole('button', { name: '50 m' }));

		await waitFor(() =>
			expect(screen.getByRole('button', { name: '50 m' })).toHaveAttribute('aria-pressed', 'true')
		);
		expect(postAction).toHaveBeenCalledWith('setStopPin', { routeId: 1, radius: 50 });
		expect(screen.getByRole('button', { name: '30 m' })).toHaveAttribute('aria-pressed', 'false');
		expect(mapText()).toHaveTextContent('40,-111 @ 50 m');
		expect(screen.getByText('Pin set (50 m radius) for new trips')).toBeInTheDocument();
		expect(invalidateAll).toHaveBeenCalledOnce();
	});

	it('does not save when the selected radius is clicked again', async () => {
		render(RouteCard, { route: makeRoute() });

		await user.click(screen.getByRole('button', { name: 'Move pin' }));
		await user.click(screen.getByRole('button', { name: '30 m' }));

		expect(postAction).not.toHaveBeenCalled();
	});

	it('uses a radius chosen before the first pin is placed', async () => {
		render(RouteCard, { route: makeRoute({ stopLatitude: null, stopLongitude: null }) });

		await user.click(screen.getByRole('button', { name: 'Set pin' }));
		await user.click(screen.getByRole('button', { name: '100 m' }));
		await waitFor(() => expect(mapText()).toHaveTextContent('no pin @ 100 m'));

		await user.click(screen.getByRole('button', { name: 'Select test point' }));

		await waitFor(() => expect(mapText()).toHaveTextContent('40.5,-111.9 @ 100 m'));
		expect(postAction).toHaveBeenLastCalledWith('setStopPin', {
			routeId: 1,
			latitude: 40.5,
			longitude: -111.9,
			radius: 100
		});
		expect(screen.getByText('Pin set (100 m radius) for new trips')).toBeInTheDocument();
	});

	it('removes the pin after the save succeeds', async () => {
		render(RouteCard, { route: makeRoute() });

		await user.click(screen.getByRole('button', { name: 'Move pin' }));
		await user.click(screen.getByRole('button', { name: 'Remove stop pin' }));

		await waitFor(() => expect(mapText()).toHaveTextContent('no pin'));
		expect(postAction).toHaveBeenCalledWith('setStopPin', { routeId: 1, clear: 'true' });
		expect(screen.queryByRole('button', { name: 'Remove stop pin' })).not.toBeInTheDocument();
		expect(screen.getByText('Stop the timer when you reach a pin')).toBeInTheDocument();
	});

	it('keeps the old pin and shows an error when the pin save fails', async () => {
		vi.mocked(postAction).mockResolvedValue(false);
		render(RouteCard, { route: makeRoute() });

		await user.click(screen.getByRole('button', { name: 'Move pin' }));
		await user.click(screen.getByRole('button', { name: 'Select test point' }));

		await waitFor(() =>
			expect(screen.getByRole('alert')).toHaveTextContent('Could not save the stop pin')
		);
		expect(mapText()).toHaveTextContent('40,-111 @ 30 m');
		expect(invalidateAll).not.toHaveBeenCalled();
	});

	it('keeps the old radius and shows an error when the radius save fails', async () => {
		vi.mocked(postAction).mockResolvedValue(false);
		render(RouteCard, { route: makeRoute() });

		await user.click(screen.getByRole('button', { name: 'Move pin' }));
		await user.click(screen.getByRole('button', { name: '50 m' }));

		await waitFor(() =>
			expect(screen.getByRole('alert')).toHaveTextContent('Could not save the stop radius')
		);
		expect(screen.getByRole('button', { name: '30 m' })).toHaveAttribute('aria-pressed', 'true');
		expect(mapText()).toHaveTextContent('40,-111 @ 30 m');
	});

	it('takes the pin and radius from reloaded page data', async () => {
		const { rerender } = render(RouteCard, { route: makeRoute() });

		await user.click(screen.getByRole('button', { name: 'Move pin' }));
		await user.click(screen.getByRole('button', { name: 'Select test point' }));
		await waitFor(() => expect(mapText()).toHaveTextContent('40.5,-111.9 @ 30 m'));

		await rerender({ route: makeRoute({ stopLatitude: 41, stopLongitude: -112, stopRadius: 10 }) });

		expect(mapText()).toHaveTextContent('41,-112 @ 10 m');
	});
});
