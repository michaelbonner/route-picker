import { describe, expect, it } from 'vitest';
import { buildDriveOptions, formatLastDriven, pluralize, UNGROUPED_KEY } from './drive-now.js';

const trip = (start: string, minutes: number | null) => {
	const startTime = new Date(start);
	return {
		startTime,
		endTime: minutes === null ? null : new Date(startTime.getTime() + minutes * 60_000)
	};
};

const route = (id: number, name: string, trips: ReturnType<typeof trip>[] = []) => ({
	id,
	name,
	trips
});

describe('buildDriveOptions', () => {
	it('lists groups with routes, then ungrouped routes as "Other routes"', () => {
		const options = buildDriveOptions(
			[
				{ id: 1, name: 'Morning commute', routes: [route(10, 'Via 6th South')] },
				{ id: 2, name: 'Empty group', routes: [] }
			],
			[route(20, 'Gym')]
		);

		expect(options.map((o) => [o.key, o.name])).toEqual([
			['1', 'Morning commute'],
			[UNGROUPED_KEY, 'Other routes']
		]);
	});

	it('calls ungrouped routes "Your routes" when there are no groups', () => {
		const options = buildDriveOptions([], [route(20, 'Gym')]);

		expect(options).toHaveLength(1);
		expect(options[0].name).toBe('Your routes');
	});

	it('returns nothing when there are no routes to drive', () => {
		expect(buildDriveOptions([{ id: 1, name: 'Empty', routes: [] }], [])).toEqual([]);
	});

	it('summarises each route and marks the fastest', () => {
		const [group] = buildDriveOptions(
			[
				{
					id: 1,
					name: 'Commute',
					routes: [
						route(10, 'Slow', [trip('2026-12-10T08:00:00', 30), trip('2026-12-01T08:00:00', 20)]),
						route(11, 'Fast', [trip('2026-12-11T08:00:00', 15)]),
						route(12, 'Untested')
					]
				}
			],
			[]
		);

		const [slow, fast, untested] = group.routes;
		expect(slow.stats.tripCount).toBe(2);
		expect(slow.stats.averageSeconds).toBe(25 * 60);
		expect(slow.lastDriven).toEqual(new Date('2026-12-10T08:00:00'));
		expect(slow.isFastest).toBe(false);
		expect(fast.isFastest).toBe(true);
		expect(untested.stats.averageSeconds).toBeNull();
		expect(untested.lastDriven).toBeNull();
		expect(group.fastestRouteName).toBe('Fast');
		expect(group.lastDriven).toEqual(new Date('2026-12-11T08:00:00'));
	});

	it('does not call a lone timed route the fastest', () => {
		const [group] = buildDriveOptions(
			[{ id: 1, name: 'Commute', routes: [route(10, 'Only', [trip('2026-12-10T08:00:00', 20)])] }],
			[]
		);

		expect(group.routes[0].isFastest).toBe(false);
		expect(group.fastestRouteName).toBeNull();
	});

	it('ignores unfinished trips for last driven', () => {
		const [group] = buildDriveOptions([], [route(10, 'A', [trip('2026-12-10T08:00:00', null)])]);

		expect(group.routes[0].lastDriven).toBeNull();
	});
});

describe('formatLastDriven', () => {
	const now = new Date('2026-12-12T12:00:00');

	it.each([
		[null, 'Never driven'],
		['2026-12-12T07:00:00', 'Driven today'],
		['2026-12-11T23:00:00', 'Driven yesterday'],
		['2026-12-09T12:00:00', 'Driven 3 days ago'],
		['2026-12-05T12:00:00', 'Driven 1 week ago'],
		['2026-11-20T12:00:00', 'Driven 3 weeks ago'],
		['2026-10-01T12:00:00', 'Driven 2 months ago'],
		['2025-12-15T12:00:00', 'Driven 11 months ago'],
		['2025-06-01T12:00:00', 'Driven over a year ago']
	])('%s → %s', (date, expected) => {
		expect(formatLastDriven(date ? new Date(date) : null, now)).toBe(expected);
	});
});

describe('pluralize', () => {
	it('uses the singular only for one', () => {
		expect(pluralize(1, 'route')).toBe('1 route');
		expect(pluralize(0, 'route')).toBe('0 routes');
		expect(pluralize(3, 'trip')).toBe('3 trips');
	});
});
