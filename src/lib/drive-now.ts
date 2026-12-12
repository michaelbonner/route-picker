import { differenceInCalendarDays } from 'date-fns';
import { getRouteStats, rankRoutes, type RouteStats } from '#lib/stats.js';

interface DriveTrip {
	startTime: Date;
	endTime: Date | null;
}

interface DriveRoute {
	id: number;
	name: string;
	trips: DriveTrip[];
}

interface DriveGroup<R extends DriveRoute> {
	id: number;
	name: string;
	routes: R[];
}

// Ungrouped routes are offered as their own choice next to the real groups.
export const UNGROUPED_KEY = 'ungrouped';

export interface DriveRouteOption<R extends DriveRoute> {
	route: R;
	stats: RouteStats;
	lastDriven: Date | null;
	// only set when the group has at least two routes with completed trips
	isFastest: boolean;
}

export interface DriveGroupOption<R extends DriveRoute> {
	key: string;
	name: string;
	routes: DriveRouteOption<R>[];
	lastDriven: Date | null;
	fastestRouteName: string | null;
}

const latest = (dates: (Date | null)[]) =>
	dates.reduce<Date | null>((max, d) => (d && (!max || d > max) ? d : max), null);

// trips are loaded newest first, but don't rely on it here
const lastDrivenAt = (trips: DriveTrip[]) =>
	latest(trips.filter((t) => t.endTime !== null).map((t) => t.startTime));

const toGroupOption = <R extends DriveRoute>(
	key: string,
	name: string,
	routes: R[]
): DriveGroupOption<R> => {
	const ranked = rankRoutes(routes);
	const fastestId = ranked.length > 1 ? ranked[0].route.id : null;
	const options = routes.map((route) => ({
		route,
		stats: getRouteStats(route.trips),
		lastDriven: lastDrivenAt(route.trips),
		isFastest: route.id === fastestId
	}));

	return {
		key,
		name,
		routes: options,
		lastDriven: latest(options.map((o) => o.lastDriven)),
		fastestRouteName: fastestId === null ? null : ranked[0].route.name
	};
};

// The choices for the "Drive now" flow: every group that has routes, then the
// ungrouped routes. Empty groups are left out since there is nothing to drive.
export const buildDriveOptions = <R extends DriveRoute>(
	groups: DriveGroup<R>[],
	ungroupedRoutes: R[]
): DriveGroupOption<R>[] => {
	const options = groups
		.filter((group) => group.routes.length > 0)
		.map((group) => toGroupOption(String(group.id), group.name, group.routes));

	if (ungroupedRoutes.length > 0) {
		options.push(
			toGroupOption(
				UNGROUPED_KEY,
				options.length > 0 ? 'Other routes' : 'Your routes',
				ungroupedRoutes
			)
		);
	}

	return options;
};

export const formatLastDriven = (date: Date | null, now = new Date()) => {
	if (!date) return 'Never driven';
	const days = differenceInCalendarDays(now, date);
	if (days <= 0) return 'Driven today';
	if (days === 1) return 'Driven yesterday';
	if (days < 7) return `Driven ${days} days ago`;
	const weeks = Math.floor(days / 7);
	if (days < 30) return `Driven ${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`;
	const months = Math.min(11, Math.floor(days / 30));
	if (days < 365) return `Driven ${months} ${months === 1 ? 'month' : 'months'} ago`;
	return 'Driven over a year ago';
};

export const pluralize = (count: number, singular: string, plural = `${singular}s`) =>
	`${count} ${count === 1 ? singular : plural}`;

export type DriveNowStep = 'group' | 'route' | 'drive';

/** Where the user is in the flow. Kept in `page.state` so the phone's back button steps back. */
export interface DriveNowSelection {
	group?: string;
	route?: number;
	// the step this entry was picked from, so the back button can say where it goes
	from?: DriveNowStep;
	// how many history entries the flow has pushed, so "Exit" can pop them all
	depth: number;
}
