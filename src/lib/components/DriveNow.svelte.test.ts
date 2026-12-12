import type { Route, RouteGroup, Trip } from '#lib/server/db/schema.js';
import { buildDriveOptions, type DriveNowSelection } from '#lib/drive-now.js';
import { tripTimers, type ActiveTrip } from '#lib/trip-timer.svelte.js';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DriveNow from './DriveNow.svelte';

vi.mock('#lib/components/Timer.svelte');
vi.mock('#lib/actions.js', () => ({ postAction: vi.fn() }));
vi.mock('$app/navigation', () => ({ refreshAll: vi.fn() }));

type DriveRoute = Route & { trips: Trip[] };

const makeTrip = (routeId: number, start: string, minutes: number): Trip => {
	const startTime = new Date(start);
	return {
		id: Math.floor(Math.random() * 1e6),
		routeId,
		startTime,
		endTime: new Date(startTime.getTime() + minutes * 60_000),
		startLocation: {},
		endLocation: {},
		path: [],
		createdAt: startTime,
		updatedAt: startTime
	} as Trip;
};

const makeRoute = (id: number, name: string, overrides: Partial<DriveRoute> = {}): DriveRoute => ({
	id,
	name,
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

const makeGroup = (
	id: number,
	name: string,
	routes: DriveRoute[]
): RouteGroup & { routes: DriveRoute[] } => ({
	id,
	name,
	userId: '1',
	createdAt: new Date(),
	updatedAt: new Date(),
	routes
});

const activeTrip = (routeId: number, routeName: string): ActiveTrip => ({
	routeId,
	routeName,
	startTime: Date.now(),
	endTime: null,
	startLocation: null,
	endLocation: null,
	path: [],
	stopPin: null,
	hasLeftStopArea: false
});

const commute = makeGroup(1, 'Morning commute', [
	makeRoute(10, 'Via 6th South', {
		trips: [makeTrip(10, '2026-12-10T08:00:00', 20), makeTrip(10, '2026-12-09T08:00:00', 22)]
	}),
	makeRoute(11, 'Via 4th South', {
		stopLatitude: 40,
		stopLongitude: -111,
		trips: [makeTrip(11, '2026-12-08T08:00:00', 30)]
	})
]);
const gym = makeGroup(2, 'Home from the gym', [makeRoute(20, 'Freeway')]);

const setup = (
	groups: (RouteGroup & { routes: DriveRoute[] })[],
	selection: DriveNowSelection,
	ungrouped: DriveRoute[] = []
) => {
	const handlers = { onselect: vi.fn(), onback: vi.fn(), onexit: vi.fn() };
	render(DriveNow, {
		options: buildDriveOptions(groups, ungrouped),
		selection,
		...handlers
	});
	return handlers;
};

describe('DriveNow', () => {
	let user: ReturnType<typeof userEvent.setup>;

	beforeEach(() => {
		user = userEvent.setup();
	});

	afterEach(() => {
		tripTimers.trips = [];
	});

	it('asks for a group first and shows a summary of each', async () => {
		const { onselect } = setup([commute, gym], { depth: 1 });

		expect(screen.getByRole('heading', { name: 'Where are you headed?' })).toBeInTheDocument();
		const commuteButton = screen.getByRole('button', { name: /Morning commute/ });
		expect(commuteButton).toHaveTextContent('2 routes');
		expect(commuteButton).toHaveTextContent('Fastest so far: Via 6th South');
		expect(screen.getByRole('button', { name: /Home from the gym/ })).toHaveTextContent(
			'1 route · Never driven'
		);

		await user.click(commuteButton);
		expect(onselect).toHaveBeenCalledWith({ group: '1', from: 'group' });
	});

	it('skips the group step when there is only one group', async () => {
		const { onselect } = setup([commute], { depth: 1 });

		expect(
			screen.getByRole('heading', { name: 'Which route are you taking?' })
		).toBeInTheDocument();
		// nothing to go back to: the flow opened on this step
		expect(screen.queryByRole('button', { name: /Change group/ })).not.toBeInTheDocument();

		await user.click(screen.getByRole('button', { name: /Via 4th South/ }));
		expect(onselect).toHaveBeenCalledWith({ group: '1', route: 11, from: 'route' });
	});

	it('treats ungrouped routes alone as a single group', () => {
		setup([], { depth: 1 }, [makeRoute(30, 'Scenic')]);

		expect(screen.getByText('Your routes')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: /Scenic/ })).toHaveTextContent('No trips yet');
	});

	it('shows route stats and marks the fastest', () => {
		setup([commute, gym], { group: '1', from: 'group', depth: 2 });

		const fast = screen.getByRole('button', { name: /Via 6th South/ });
		expect(fast).toHaveTextContent('Fastest');
		expect(fast).toHaveTextContent('21m avg · 2 trips');
		expect(screen.getByRole('button', { name: /Via 4th South/ })).toHaveTextContent(
			'30m avg · 1 trip'
		);
	});

	it('goes back and exits through the callbacks', async () => {
		const { onback, onexit } = setup([commute, gym], { group: '1', from: 'group', depth: 2 });

		await user.click(screen.getByRole('button', { name: /Change group/ }));
		expect(onback).toHaveBeenCalledOnce();

		await user.click(screen.getByRole('button', { name: /Close/ }));
		expect(onexit).toHaveBeenCalledOnce();
	});

	it('shows a focused drive view with the timer and no trip history or map', () => {
		setup([commute, gym], { group: '1', route: 11, from: 'route', depth: 3 });

		expect(screen.getByRole('heading', { name: 'Via 4th South' })).toBeInTheDocument();
		expect(screen.getByTestId('timer-mock')).toHaveTextContent('Timer Mock for Route 11');
		expect(
			screen.getByText(/stops by itself when you reach your auto-stop pin/)
		).toBeInTheDocument();
		expect(screen.getByText(/Fastest so far:/)).toHaveTextContent('Via 6th South');
		expect(screen.queryByText(/trip history/i)).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: /map/i })).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: /Change route/ })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: /All routes/ })).toBeInTheDocument();
	});

	it('falls back to choosing a route when the selected one no longer exists', () => {
		setup([commute, gym], { group: '1', route: 999, from: 'route', depth: 3 });

		expect(
			screen.getByRole('heading', { name: 'Which route are you taking?' })
		).toBeInTheDocument();
		// earlier history entries would land on this same screen, so only offer the exit
		expect(screen.queryByRole('button', { name: /Change/ })).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: /Close/ })).toBeInTheDocument();
	});

	it('skips to the only group left when the selected group no longer exists', () => {
		setup([commute], { group: '2', from: 'group', depth: 2 });

		expect(
			screen.getByRole('heading', { name: 'Which route are you taking?' })
		).toBeInTheDocument();
		expect(screen.getByText('Morning commute')).toBeInTheDocument();
	});

	it('labels the back button after the step the route was picked from', () => {
		setup([commute, gym], { group: '1', route: 11, from: 'group', depth: 2 });

		expect(screen.getByRole('button', { name: /Change group/ })).toBeInTheDocument();
	});

	it('marks a stopped but unsaved trip differently from a running one', () => {
		tripTimers.trips = [
			{ ...activeTrip(10, 'Via 6th South'), endTime: Date.now() },
			activeTrip(11, 'Via 4th South')
		];
		setup([commute, gym], { group: '1', from: 'group', depth: 2 });

		expect(screen.getByRole('button', { name: /Finished trip to save/ })).toHaveTextContent(
			'Via 6th South'
		);
		expect(screen.getByRole('button', { name: /^Via 6th South/ })).toHaveTextContent(
			'Unsaved trip'
		);
		expect(screen.getByRole('button', { name: /^Via 4th South/ })).toHaveTextContent('Timing now');
	});

	it('hides the auto-stop hint once a trip has started', () => {
		tripTimers.trips = [activeTrip(11, 'Via 4th South')];
		setup([commute, gym], { group: '1', route: 11, from: 'route', depth: 3 });

		expect(screen.queryByText(/stops by itself/)).not.toBeInTheDocument();
		// the trip on screen isn't repeated as a shortcut
		expect(screen.queryByRole('button', { name: /Trip in progress/ })).not.toBeInTheDocument();
	});

	it('confirms a save once the new trip arrives in the page data', async () => {
		const handlers = { onselect: vi.fn(), onback: vi.fn(), onexit: vi.fn() };
		const selection = { group: '1', route: 11, from: 'route' as const, depth: 3 };
		const { rerender } = render(DriveNow, {
			options: buildDriveOptions([commute, gym], []),
			selection,
			...handlers
		});
		expect(screen.queryByText(/Trip saved/)).not.toBeInTheDocument();

		const fourth = commute.routes[1];
		const updated = makeGroup(1, 'Morning commute', [
			commute.routes[0],
			{ ...fourth, trips: [makeTrip(11, '2026-12-12T08:00:00', 25), ...fourth.trips] }
		]);
		await rerender({ options: buildDriveOptions([updated, gym], []), selection, ...handlers });

		expect(screen.getByRole('status')).toHaveTextContent('Trip saved · 25m');
		await user.click(screen.getByRole('button', { name: 'Done' }));
		expect(handlers.onexit).toHaveBeenCalledOnce();
	});

	it('offers a shortcut back to a trip that is already being timed', async () => {
		tripTimers.trips = [activeTrip(20, 'Freeway')];
		const { onselect } = setup([commute, gym], { depth: 1 });

		const shortcut = screen.getByRole('button', { name: /Trip in progress/ });
		expect(shortcut).toHaveTextContent('Freeway');

		await user.click(shortcut);
		expect(onselect).toHaveBeenCalledWith({ group: '2', route: 20, from: 'group' });
	});
});
