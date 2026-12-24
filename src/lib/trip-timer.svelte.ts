import { browser } from '$app/env';
import { refreshAll } from '$app/navigation';
import { postAction } from '#lib/actions.js';
import type { Location } from '#lib/types.js';
import { advanceArrival, DEFAULT_STOP_RADIUS_METERS, type Point } from '#lib/geo.js';

export interface ActiveTrip {
	routeId: number;
	routeName: string;
	startTime: number;
	// set once the timer is stopped; the trip then waits to be saved or discarded
	endTime: number | null;
	startLocation: Location | null;
	endLocation: Location | null;
	path: Location[];
	stopPin: Point | null;
	stopRadius?: number;
	hasLeftStopArea: boolean;
}

const STORAGE_KEY = 'route-picker:active-trips';
const PATH_SAMPLE_MS = 5000;

const geolocationOptions: PositionOptions = {
	enableHighAccuracy: true,
	timeout: 5000,
	maximumAge: 5 * 1000 // allow cached positions for 5 seconds
};

// No timeout while watching: a stationary phone may not report a new fix for a
// while, and browsers surface that as a TIMEOUT error on every watch interval.
const watchOptions: PositionOptions = {
	enableHighAccuracy: true,
	maximumAge: 5 * 1000
};

const toLocation = (position: GeolocationPosition): Location => ({
	coords: {
		accuracy: position.coords.accuracy,
		altitude: position.coords.altitude,
		altitudeAccuracy: position.coords.altitudeAccuracy,
		heading: position.coords.heading,
		latitude: position.coords.latitude,
		longitude: position.coords.longitude,
		speed: position.coords.speed
	},
	timestamp: position.timestamp
});

const getPosition = (onLocation: (location: Location) => void) => {
	if (!browser || !navigator.geolocation) return;
	navigator.geolocation.getCurrentPosition(
		(position) => onLocation(toLocation(position)),
		(error) => console.error(error),
		geolocationOptions
	);
};

/**
 * Timers live here rather than in a component so a running trip survives the
 * route card being collapsed, the page reloading, or the phone killing the tab.
 */
class TripTimers {
	trips = $state<ActiveTrip[]>([]);
	now = $state(Date.now());
	savingIds = $state<number[]>([]);
	errors = $state<Record<number, string>>({});
	locationErrors = $state<Record<number, string>>({});
	wakeLockActive = $state(false);
	lastSaved = $state<{ routeId: number; routeName: string; seconds: number } | null>(null);

	#tickId: number | null = null;
	#savedClearId: number | null = null;
	#wakeLock: WakeLockSentinel | null = null;
	#wakeLockPending = false;
	#visibilityListenerAttached = false;
	#pathWatchIds = new Map<number, number>();
	#arrivalFixes = new Map<number, number>();
	#loaded = false;

	load() {
		if (!browser || this.#loaded) return;
		this.#loaded = true;

		try {
			const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
			if (Array.isArray(stored)) this.trips = stored;
		} catch {
			// unreadable storage just means no restored trips
		}

		for (const trip of this.trips) {
			if (trip.endTime === null) this.#startPathSampling(trip.routeId);
		}
		this.#attachVisibilityListener();
		this.#syncTick();
		void this.#syncWakeLock();
	}

	get(routeId: number) {
		return this.trips.find((trip) => trip.routeId === routeId);
	}

	runningOtherThan(routeId: number) {
		return this.trips.find((trip) => trip.routeId !== routeId && trip.endTime === null);
	}

	elapsedSeconds(trip: ActiveTrip) {
		return ((trip.endTime ?? this.now) - trip.startTime) / 1000;
	}

	isSaving(routeId: number) {
		return this.savingIds.includes(routeId);
	}

	start(
		routeId: number,
		routeName: string,
		stopPin: Point | null = null,
		stopRadius: number = DEFAULT_STOP_RADIUS_METERS
	) {
		if (this.get(routeId)) return;

		this.now = Date.now();
		this.trips.push({
			routeId,
			routeName,
			startTime: this.now,
			endTime: null,
			startLocation: null,
			endLocation: null,
			path: [],
			stopPin,
			stopRadius,
			hasLeftStopArea: false
		});
		delete this.errors[routeId];
		delete this.locationErrors[routeId];
		if (this.lastSaved?.routeId === routeId) this.lastSaved = null;

		this.#attachVisibilityListener();
		this.#startPathSampling(routeId);
		this.#syncTick();
		void this.#syncWakeLock();
		this.#persist();
	}

	// Resumes a trip that was stopped by mistake: keeps startTime intact so elapsed
	// time reflects the continuous drive, and resets hasLeftStopArea so auto-stop
	// does not immediately re-trigger while still inside the stop radius.
	resume(routeId: number) {
		const trip = this.get(routeId);
		if (!trip || trip.endTime === null || this.isSaving(routeId)) return;

		trip.endTime = null;
		trip.endLocation = null;
		trip.hasLeftStopArea = false;
		delete this.errors[routeId];
		delete this.locationErrors[routeId];

		this.#startPathSampling(routeId);
		this.#syncTick();
		void this.#syncWakeLock();
		this.#persist();
	}

	stop(routeId: number, location?: Location) {
		const trip = this.get(routeId);
		if (!trip || trip.endTime !== null) return;

		trip.endTime = Date.now();
		if (location) trip.endLocation = location;
		this.#stopPathSampling(routeId);
		delete this.locationErrors[routeId];
		if (!location)
			getPosition((location) => {
				const current = this.get(routeId);
				if (current && current.endTime !== null) {
					current.endLocation = location;
					this.#persist();
				}
			});
		this.#syncTick();
		void this.#syncWakeLock();
		this.#persist();
	}

	discard(routeId: number) {
		this.#stopPathSampling(routeId);
		this.trips = this.trips.filter((trip) => trip.routeId !== routeId);
		delete this.errors[routeId];
		delete this.locationErrors[routeId];
		this.#syncTick();
		void this.#syncWakeLock();
		this.#persist();
	}

	async save(routeId: number) {
		const trip = this.get(routeId);
		if (!trip || trip.endTime === null || this.isSaving(routeId)) return;

		const routeName = trip.routeName;
		const seconds = Math.max(0, (trip.endTime - trip.startTime) / 1000);

		this.savingIds.push(routeId);
		delete this.errors[routeId];

		const saved = await postAction('postTrip', {
			startTime: new Date(trip.startTime).toISOString(),
			endTime: new Date(trip.endTime).toISOString(),
			routeId,
			// the columns are NOT NULL; {} (their default) means location was unavailable
			startLocation: JSON.stringify(trip.startLocation ?? {}),
			endLocation: JSON.stringify(trip.endLocation ?? {}),
			path: JSON.stringify(trip.path)
		});

		this.savingIds = this.savingIds.filter((id) => id !== routeId);

		if (saved) {
			this.discard(routeId);
			this.lastSaved = { routeId, routeName, seconds };
			if (browser) {
				if (this.#savedClearId !== null) window.clearTimeout(this.#savedClearId);
				this.#savedClearId = window.setTimeout(() => {
					if (this.lastSaved?.routeId === routeId) this.lastSaved = null;
					this.#savedClearId = null;
				}, 6000);
			}
			// refreshAll keeps page.state, so a save doesn't close the Drive now flow
			await refreshAll();
		} else {
			this.errors[routeId] = "Couldn't save this trip. It's kept here — try again.";
		}
	}

	#startPathSampling(routeId: number) {
		if (!browser || this.#pathWatchIds.has(routeId)) return;
		if (!navigator.geolocation) {
			this.locationErrors[routeId] =
				'Location is unavailable in this browser. Auto-stop cannot run.';
			return;
		}
		const id = navigator.geolocation.watchPosition(
			(position) => {
				const trip = this.get(routeId);
				if (!trip || trip.endTime !== null) return;
				const location = toLocation(position);
				delete this.locationErrors[routeId];
				if (!trip.startLocation) trip.startLocation = location;
				const lastSample = trip.path.at(-1);
				if (!lastSample || location.timestamp - lastSample.timestamp >= PATH_SAMPLE_MS)
					trip.path.push(location);
				this.#checkArrival(trip, location);
				this.#persist();
			},
			() => {
				this.locationErrors[routeId] =
					'Location updates stopped. Check location permission or stop this trip manually.';
			},
			watchOptions
		);
		this.#pathWatchIds.set(routeId, id);
	}

	#stopPathSampling(routeId: number) {
		const id = this.#pathWatchIds.get(routeId);
		if (id !== undefined) navigator.geolocation.clearWatch(id);
		this.#pathWatchIds.delete(routeId);
		this.#arrivalFixes.delete(routeId);
	}

	#checkArrival(trip: ActiveTrip, location: Location) {
		if (!trip.stopPin) return;
		const progress = advanceArrival(
			{
				hasLeft: trip.hasLeftStopArea,
				insideFixes: this.#arrivalFixes.get(trip.routeId) ?? 0,
				shouldStop: false
			},
			location,
			trip.stopPin,
			trip.stopRadius ?? DEFAULT_STOP_RADIUS_METERS
		);
		trip.hasLeftStopArea = progress.hasLeft;
		if (progress.shouldStop) this.stop(trip.routeId, location);
		else this.#arrivalFixes.set(trip.routeId, progress.insideFixes);
	}

	// Only tick the shared clock while something is actually running.
	#syncTick() {
		if (!browser) return;
		const anyRunning = this.trips.some((trip) => trip.endTime === null);

		if (anyRunning && this.#tickId === null) {
			this.#tickId = window.setInterval(() => (this.now = Date.now()), 250);
		} else if (!anyRunning && this.#tickId !== null) {
			window.clearInterval(this.#tickId);
			this.#tickId = null;
		}
	}

	#attachVisibilityListener() {
		if (!browser || this.#visibilityListenerAttached) return;
		this.#visibilityListenerAttached = true;
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') {
				void this.#syncWakeLock();
			}
		});
	}

	async #syncWakeLock() {
		if (!browser || !('wakeLock' in navigator) || !navigator.wakeLock) return;
		const anyRunning = this.trips.some((trip) => trip.endTime === null);

		if (anyRunning) {
			if ((this.#wakeLock && !this.#wakeLock.released) || this.#wakeLockPending) return;
			this.#wakeLockPending = true;
			try {
				const sentinel = await navigator.wakeLock.request('screen');
				const stillRunning = this.trips.some((trip) => trip.endTime === null);
				if (!stillRunning || (this.#wakeLock && !this.#wakeLock.released)) {
					try {
						await sentinel.release();
					} catch {
						// already released
					}
					return;
				}
				this.#wakeLock = sentinel;
				this.wakeLockActive = true;
				sentinel.addEventListener('release', () => {
					if (this.#wakeLock === sentinel) {
						this.#wakeLock = null;
						this.wakeLockActive = false;
					}
				});
			} catch {
				this.wakeLockActive = false;
			} finally {
				this.#wakeLockPending = false;
			}
		} else if (this.#wakeLock) {
			const sentinel = this.#wakeLock;
			this.#wakeLock = null;
			this.wakeLockActive = false;
			try {
				await sentinel.release();
			} catch {
				// already released
			}
		}
	}

	#persist() {
		if (!browser) return;
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify($state.snapshot(this.trips)));
		} catch {
			// storage can be full or blocked; the in-memory timer still works
		}
	}
}

export const tripTimers = new TripTimers();
