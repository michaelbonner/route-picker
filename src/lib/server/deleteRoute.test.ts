import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/db/index.js', () => ({
	db: {
		delete: vi.fn(),
		transaction: vi.fn(),
		query: { route: { findFirst: vi.fn() } }
	}
}));

import { db } from '#lib/server/db/index.js';
import { route, trip } from '#lib/server/db/schema.js';
import { actions } from '../../routes/+page.server.js';

describe('deleteRoute server action', () => {
	const mockRequest = { formData: vi.fn() };
	const ownerLocals = { session: { userId: 'owner' } } as App.Locals;

	const mockDeleteTransaction = () => {
		const whereMock = vi.fn().mockResolvedValue({ success: true });
		vi.mocked(db.delete).mockReturnValue({ where: whereMock } as never);
		vi.mocked(db.transaction).mockImplementation(((fn: (tx: typeof db) => unknown) =>
			fn(db)) as never);
		return { whereMock };
	};

	beforeEach(() => vi.clearAllMocks());
	afterEach(() => vi.resetAllMocks());

	it('should atomically delete an owned route and its trips inside a transaction', async () => {
		mockRequest.formData.mockResolvedValue(new Map([['id', '42']]));
		vi.mocked(db.query.route.findFirst).mockResolvedValue({ id: 42, userId: 'owner' } as never);
		const { whereMock } = mockDeleteTransaction();

		const result = await actions.deleteRoute({
			request: mockRequest as unknown as Request,
			locals: ownerLocals
		});

		expect(result).toEqual({ success: true });
		expect(db.transaction).toHaveBeenCalledOnce();
		expect(db.delete).toHaveBeenNthCalledWith(1, trip);
		expect(db.delete).toHaveBeenNthCalledWith(2, route);
		expect(whereMock).toHaveBeenCalledTimes(2);
	});

	it('should fail when no ID is provided', async () => {
		mockRequest.formData.mockResolvedValue(new Map<string, string>());

		const result = await actions.deleteRoute({
			request: mockRequest as unknown as Request,
			locals: ownerLocals
		});

		expect(result).toEqual({ success: false, error: 'No route id provided' });
		expect(db.transaction).not.toHaveBeenCalled();
	});

	it('should fail when ID is invalid', async () => {
		mockRequest.formData.mockResolvedValue(new Map([['id', 'abc']]));

		const result = await actions.deleteRoute({
			request: mockRequest as unknown as Request,
			locals: ownerLocals
		});

		expect(result).toEqual({ success: false, error: 'Invalid route id' });
		expect(db.transaction).not.toHaveBeenCalled();
	});

	it('should reject unauthenticated requests', async () => {
		mockRequest.formData.mockResolvedValue(new Map([['id', '42']]));

		const result = await actions.deleteRoute({
			request: mockRequest as unknown as Request,
			locals: { session: null } as App.Locals
		});

		expect(result).toEqual({ success: false, error: 'Unauthorized' });
		expect(db.transaction).not.toHaveBeenCalled();
	});

	it('should not delete a route the user does not own', async () => {
		mockRequest.formData.mockResolvedValue(new Map([['id', '42']]));
		vi.mocked(db.query.route.findFirst).mockResolvedValue(undefined);

		const result = await actions.deleteRoute({
			request: mockRequest as unknown as Request,
			locals: ownerLocals
		});

		expect(result).toEqual({ success: false, error: 'Route not found' });
		expect(db.transaction).not.toHaveBeenCalled();
	});
});
