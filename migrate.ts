// Applies pending Drizzle migrations on container boot, before build/index.js
// (the adapter-bun server) binds.
//
// This replaces `drizzle-kit migrate` in `start`. When Postgres is unreachable,
// drizzle-kit exits 1 without printing why, so a crash loop shows nothing but
// `script "db:migrate" exited with code 1`, and the container restarts every
// few seconds until the database comes back.
//
// Here connection failures are retried for a bounded window with the real
// error logged, and any other failure (a bad migration, wrong credentials)
// exits non-zero immediately so Dokploy keeps the previous container serving.
//
// Uses node-postgres (`pg`), like the app itself, and the same folder and
// tracking table as drizzle-kit (./drizzle, drizzle.__drizzle_migrations), so
// `bun run db:migrate` locally and this script stay interchangeable.
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

const MAX_WAIT_MS = 90_000;
const RETRY_DELAY_MS = 3_000;

// Node socket errors and Postgres SQLSTATEs that mean "database not up yet".
const TRANSIENT_CODES = new Set([
	'ECONNREFUSED',
	'ECONNRESET',
	'ENOTFOUND',
	'EAI_AGAIN',
	'ETIMEDOUT',
	'EHOSTUNREACH',
	'ENETUNREACH',
	'EADDRNOTAVAIL',
	'EPIPE',
	'ECONNABORTED',
	'08001', // sqlclient_unable_to_establish_sqlconnection, e.g. from a pooler
	'08006', // connection_failure, e.g. a pooler whose Postgres is restarting
	'57P01', // admin_shutdown: Postgres is stopping (restart / image upgrade)
	'57P02', // crash_shutdown
	'57P03', // cannot_connect_now: the database system is starting up
	'53300' // too_many_connections
]);

// pg reports these without a `.code`: its own connectionTimeoutMillis firing
// ("timeout expired" / "Connection terminated due to connection timeout"), and
// the server closing the socket mid-startup ("Connection terminated unexpectedly").
const TRANSIENT_MESSAGES = [
	'timeout expired',
	'Connection terminated due to connection timeout',
	'Connection terminated unexpectedly'
];

// drizzle-orm wraps driver errors in DrizzleQueryError ("Failed query: ..."),
// which hides the code and message that say why; unwrap to the root cause.
function rootCause(err: unknown): unknown {
	let current = err;
	while (current instanceof Error && current.cause != null) current = current.cause;
	return current;
}

// A connect to a multi-address host (e.g. dual-stack DNS) can reject with an
// AggregateError: empty message, per-address errors in `.errors`, and no
// `.code` when those errors disagree.
function subErrors(root: unknown): unknown[] | undefined {
	return root instanceof AggregateError && root.errors.length > 0 ? root.errors : undefined;
}

function describe(err: unknown): string {
	const root = rootCause(err);
	const subs = subErrors(root);
	if (subs && !(root as Error).message) return subs.map(describe).join('; ');
	if (root instanceof Error) {
		const { code, detail, hint } = root as { code?: unknown; detail?: unknown; hint?: unknown };
		let text = typeof code === 'string' ? `${code}: ${root.message}` : root.message;
		if (typeof detail === 'string' && detail) text += ` (detail: ${detail})`;
		if (typeof hint === 'string' && hint) text += ` (hint: ${hint})`;
		return text;
	}
	return String(root);
}

// An AggregateError only bundles per-address connect attempts, before any
// Postgres traffic, so it can't hide a SQL or auth failure: retry if any
// address failed transiently. E.g. where IPv6 is disabled, `::1` fails with
// EAFNOSUPPORT while 127.0.0.1 is ECONNREFUSED because Postgres is starting.
function isTransient(err: unknown): boolean {
	const root = rootCause(err);
	const subs = subErrors(root);
	if (subs) return subs.some(isTransient);
	const code = (root as { code?: unknown } | null)?.code;
	if (typeof code === 'string') return TRANSIENT_CODES.has(code);
	return root instanceof Error && TRANSIENT_MESSAGES.some((m) => root.message.includes(m));
}

// DrizzleQueryError carries the SQL that failed in `.query`. Only for errors
// Postgres itself returned (pg.DatabaseError), and not connection, auth or
// missing-database ones (SQLSTATE classes 08 and 28, and 3D000): those, and
// socket errors mid-migration, say nothing about the statement.
function failedQuery(err: unknown): string | undefined {
	const root = rootCause(err);
	if (!(root instanceof pg.DatabaseError)) return undefined;
	const code = root.code ?? '';
	if (/^(08|28)/.test(code) || code === '3D000') return undefined;
	const query = (err as { query?: unknown } | null)?.query;
	return typeof query === 'string' && query ? query : undefined;
}

// client.end() waits for the server to acknowledge; never let a stalled socket
// hold up boot (or the retry loop).
async function endWithin(client: pg.Client, ms: number): Promise<void> {
	await Promise.race([
		client.end().catch(() => {}),
		new Promise<void>((resolve) => setTimeout(resolve, ms).unref())
	]);
}

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('[migrate] DATABASE_URL is not set');
	process.exit(1);
}

const deadline = Date.now() + MAX_WAIT_MS;

for (let attempt = 1; ; attempt++) {
	// Keep the last attempt from running past the overall deadline.
	const connectionTimeoutMillis = Math.max(1_000, Math.min(10_000, deadline - Date.now()));
	// keepAlive: connectionTimeoutMillis only covers connect(); TCP keepalive
	// turns a connection that silently dies mid-migration into an error.
	const client = new pg.Client({
		connectionString: url,
		connectionTimeoutMillis,
		keepAlive: true,
		keepAliveInitialDelayMillis: 10_000
	});
	// When the connection breaks (a reset socket, or 57P01 while Postgres
	// restarts), pg emits the cause as an 'error' event, then rejects every later
	// query, drizzle's rollback included, with "Client has encountered a
	// connection error and is not queryable". Keep that first cause to classify
	// and log. The listener also stops the event from crashing the process.
	let connectionError: unknown;
	client.on('error', (err) => {
		connectionError ??= err;
	});
	try {
		await client.connect();
		await migrate(drizzle(client), { migrationsFolder: './drizzle' });
		console.log('[migrate] migrations applied');
		// Migrations are committed; don't let a stalled socket close block boot.
		await endWithin(client, 5_000);
		process.exit(0);
	} catch (caught) {
		await endWithin(client, 1_000);
		const err = connectionError ?? caught;
		if (isTransient(err) && Date.now() + RETRY_DELAY_MS < deadline) {
			console.warn(
				`[migrate] database not reachable (attempt ${attempt}): ${describe(err)}; retrying in ${RETRY_DELAY_MS / 1000}s`
			);
			await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
			continue;
		}
		if (isTransient(err)) {
			console.error(
				`[migrate] failed: database still not reachable after ${attempt} attempts: ${describe(err)}`
			);
			process.exit(1);
		}
		console.error(`[migrate] failed: ${describe(err)}`);
		const query = failedQuery(err);
		if (query) console.error(`[migrate] failing statement:\n${query}`);
		process.exit(1);
	}
}
