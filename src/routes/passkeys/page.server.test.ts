import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/db/index.js', () => ({
	db: {
		query: {
			passkey: {
				findMany: vi.fn()
			}
		}
	}
}));

vi.mock('@sveltejs/kit', () => ({
	redirect: vi.fn((status: number, location: string) => {
		const err = new Error(`Redirect ${status} to ${location}`);
		(err as Error & { status: number; location: string }).status = status;
		(err as Error & { status: number; location: string }).location = location;
		throw err;
	})
}));

import { db } from '#lib/server/db/index.js';
import { redirect } from '@sveltejs/kit';
import { load } from './+page.server.js';

describe('/passkeys page server load', () => {
	beforeEach(() => vi.clearAllMocks());
	afterEach(() => vi.resetAllMocks());

	it('redirects unauthenticated users to home', async () => {
		const event = { locals: { session: null, user: null } } as unknown as Parameters<
			typeof load
		>[0];

		await expect(load(event)).rejects.toMatchObject({ status: 303, location: '/' });
		expect(redirect).toHaveBeenCalledWith(303, '/');
		expect(db.query.passkey.findMany).not.toHaveBeenCalled();
	});

	it('returns sanitized passkeys with resolved authenticator names', async () => {
		const createdAt = new Date('2026-05-01T12:00:00Z');
		(db.query.passkey.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
			{
				id: 'pk-1',
				name: 'Work MacBook',
				publicKey: 'super-secret-key-material',
				userId: 'user-1',
				credentialID: 'cred-1',
				counter: 3,
				deviceType: 'multiDevice',
				backedUp: true,
				transports: 'internal,hybrid',
				createdAt,
				aaguid: 'bada5566-a7aa-401f-bd96-45619a55120d'
			},
			{
				id: 'pk-2',
				name: null,
				publicKey: 'another-key',
				userId: 'user-1',
				credentialID: 'cred-2',
				counter: 0,
				deviceType: 'singleDevice',
				backedUp: false,
				transports: null,
				createdAt: null,
				aaguid: '00000000-0000-0000-0000-000000000000'
			}
		]);

		const event = {
			locals: {
				session: { userId: 'user-1' },
				user: { id: 'user-1' }
			}
		} as unknown as Parameters<typeof load>[0];

		const result = await load(event);

		expect(db.query.passkey.findMany).toHaveBeenCalledTimes(1);
		expect(result).toEqual({
			passkeys: [
				{
					id: 'pk-1',
					name: 'Work MacBook',
					deviceType: 'multiDevice',
					backedUp: true,
					createdAt,
					authenticatorName: '1Password'
				},
				{
					id: 'pk-2',
					name: null,
					deviceType: 'singleDevice',
					backedUp: false,
					createdAt: null,
					authenticatorName: null
				}
			]
		});
		expect(result && 'passkeys' in result && result.passkeys[0]).not.toHaveProperty('publicKey');
		expect(result && 'passkeys' in result && result.passkeys[0]).not.toHaveProperty('credentialID');
	});
});
