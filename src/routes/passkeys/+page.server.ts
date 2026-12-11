import { getAuthenticatorName } from '@better-auth/passkey';
import { db } from '#lib/server/db/index.js';
import { passkey } from '#lib/server/db/schema.js';
import { redirect } from '@sveltejs/kit';
import { desc, eq } from 'drizzle-orm';
import type { PageServerLoad } from './$types';

export interface PasskeySummary {
	id: string;
	name: string | null;
	deviceType: string;
	backedUp: boolean;
	createdAt: Date | null;
	authenticatorName: string | null;
}

export const load: PageServerLoad = async (event) => {
	const session = event.locals.session;

	if (!session?.userId) {
		redirect(303, '/');
	}

	const rows = await db.query.passkey.findMany({
		where: eq(passkey.userId, session.userId),
		orderBy: [desc(passkey.createdAt)]
	});

	const passkeys: PasskeySummary[] = rows.map((row) => ({
		id: row.id,
		name: row.name,
		deviceType: row.deviceType,
		backedUp: row.backedUp,
		createdAt: row.createdAt,
		authenticatorName: getAuthenticatorName(row.aaguid) ?? null
	}));

	return {
		passkeys
	};
};
