import type { Route, Trip } from '#lib/server/db/schema.js';
import { render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RouteCard from './RouteCard.svelte';

describe('RouteCard basic functionality', () => {
	const mockRoute: Route & { trips: Trip[] } = {
		id: 1,
		name: 'Test Route',
		stopLatitude: null,
		stopLongitude: null,
		stopRadius: 30,
		userId: '1',
		routeGroupId: null,
		trips: [],
		createdAt: new Date(),
		updatedAt: new Date()
	};

	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal('fetch', vi.fn());
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		// Clean up DOM between tests
		document.body.innerHTML = '';
	});

	it('should render route name', () => {
		render(RouteCard, { route: mockRoute });

		expect(screen.getByText('Test Route')).toBeInTheDocument();
	});

	it('should show edit button', () => {
		render(RouteCard, { route: mockRoute });

		const editButton = screen.getByRole('button', { name: /edit route name/i });
		expect(editButton).toBeInTheDocument();
	});
});
