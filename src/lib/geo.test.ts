import { describe, expect, it } from 'vitest';
import {
	advanceArrival,
	departureRadiusFor,
	endpointOffsets,
	isUsableFix,
	maxAccuracyFor
} from './geo.js';
import type { Location } from './types.js';

const fix = (latitude: number, accuracy = 10, timestamp = Date.now()): Location => ({
	coords: {
		latitude,
		longitude: 0,
		accuracy,
		altitude: null,
		altitudeAccuracy: null,
		heading: null,
		speed: null
	},
	timestamp
});

describe('endpoint variation', () => {
	it('reports each recorded point relative to the average and leaves missing points unknown', () => {
		const result = endpointOffsets([fix(0), {}, fix(0.002)], (value) => value);
		expect(result.count).toBe(2);
		expect(result.offsets[0]).toBeCloseTo(111, 0);
		expect(result.offsets[1]).toBeNull();
		expect(result.offsets[2]).toBeCloseTo(111, 0);
	});
});

describe('arrival', () => {
	it('requires departure and two accurate readings inside the stop area', () => {
		const pin = { latitude: 0, longitude: 0 };
		let progress = { hasLeft: false, insideFixes: 0, shouldStop: false };
		progress = advanceArrival(progress, fix(0), pin);
		expect(progress.shouldStop).toBe(false);
		// ~55 m away is not far enough to count as departed (>75 m required)
		progress = advanceArrival(progress, fix(0.0005), pin);
		expect(progress.hasLeft).toBe(false);
		// ~111 m away marks departure
		progress = advanceArrival(progress, fix(0.001), pin);
		expect(progress.hasLeft).toBe(true);
		// Coarse fix (50 m accuracy > 30 m max) is ignored
		progress = advanceArrival(progress, fix(0, 50), pin);
		expect(progress.insideFixes).toBe(0);
		// ~55 m away (e.g. next street over) is outside the 30 m stop radius
		progress = advanceArrival(progress, fix(0.0005), pin);
		expect(progress.insideFixes).toBe(0);
		expect(progress.shouldStop).toBe(false);
		// ~22 m away is inside the 30 m stop radius
		progress = advanceArrival(progress, fix(0.0002), pin);
		expect(progress.insideFixes).toBe(1);
		expect(progress.shouldStop).toBe(false);
		progress = advanceArrival(progress, fix(0), pin);
		expect(progress.shouldStop).toBe(true);
	});

	it('respects custom stop radii (10, 50, 100 m)', () => {
		const pin = { latitude: 0, longitude: 0 };

		// 10 m radius: ~22 m away does not trigger stop, ~5 m away does
		let tight = { hasLeft: true, insideFixes: 0, shouldStop: false };
		tight = advanceArrival(tight, fix(0.0002), pin, 10);
		expect(tight.insideFixes).toBe(0);
		tight = advanceArrival(tight, fix(0.00005), pin, 10);
		expect(tight.insideFixes).toBe(1);
		tight = advanceArrival(tight, fix(0.00005), pin, 10);
		expect(tight.shouldStop).toBe(true);

		// 100 m radius: departure requires >250 m (~200 m does not depart, ~300 m does)
		let wide = { hasLeft: false, insideFixes: 0, shouldStop: false };
		wide = advanceArrival(wide, fix(0.0018, 20), pin, 100);
		expect(wide.hasLeft).toBe(false);
		wide = advanceArrival(wide, fix(0.0027, 20), pin, 100);
		expect(wide.hasLeft).toBe(true);
		// ~55 m away triggers stop after two fixes
		wide = advanceArrival(wide, fix(0.0005, 50), pin, 100);
		expect(wide.insideFixes).toBe(1);
		wide = advanceArrival(wide, fix(0.0005, 50), pin, 100);
		expect(wide.shouldStop).toBe(true);
	});

	it('allows departure with moderate GPS accuracy while keeping arrival accuracy strict', () => {
		const pin = { latitude: 0, longitude: 0 };
		let progress = { hasLeft: false, insideFixes: 0, shouldStop: false };
		// 40 m accuracy at ~111 m away still marks departure for a 10 m route
		progress = advanceArrival(progress, fix(0.001, 40), pin, 10);
		expect(progress.hasLeft).toBe(true);
		// 40 m accuracy at the pin is too coarse for 10 m arrival (max 15 m)
		progress = advanceArrival(progress, fix(0, 40), pin, 10);
		expect(progress.insideFixes).toBe(0);
		// 15 m accuracy at the pin is accepted
		progress = advanceArrival(progress, fix(0, 15), pin, 10);
		expect(progress.insideFixes).toBe(1);
	});

	it('scales departure and accuracy thresholds and checks accuracy boundaries', () => {
		expect(departureRadiusFor(10)).toBe(50);
		expect(departureRadiusFor(30)).toBe(75);
		expect(departureRadiusFor(50)).toBe(125);
		expect(departureRadiusFor(100)).toBe(250);
		expect(maxAccuracyFor(10)).toBe(15);
		expect(maxAccuracyFor(30)).toBe(30);
		expect(maxAccuracyFor(50)).toBe(50);
		expect(maxAccuracyFor(100)).toBe(75);
		expect(isUsableFix(fix(0, 30), 30)).toBe(true);
		expect(isUsableFix(fix(0, 31), 30)).toBe(false);
	});
});
