import {
	pgTable,
	serial,
	text,
	integer,
	timestamp,
	json,
	index,
	boolean,
	doublePrecision
} from 'drizzle-orm/pg-core';
import { relations, type InferSelectModel } from 'drizzle-orm';

export type User = InferSelectModel<typeof user>;
export type Passkey = InferSelectModel<typeof passkey>;
export type Route = InferSelectModel<typeof route>;
export type RouteGroup = InferSelectModel<typeof routeGroup>;
export type Trip = InferSelectModel<typeof trip>;

export const user = pgTable('user', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	emailVerified: boolean('emailVerified').notNull(),
	image: text('image'),
	createdAt: timestamp('createdAt').notNull(),
	updatedAt: timestamp('updatedAt').notNull()
});

export const session = pgTable('session', {
	id: text('id').primaryKey(),
	expiresAt: timestamp('expiresAt').notNull(),
	token: text('token').notNull().unique(),
	createdAt: timestamp('createdAt').notNull(),
	updatedAt: timestamp('updatedAt').notNull(),
	ipAddress: text('ipAddress'),
	userAgent: text('userAgent'),
	userId: text('userId')
		.notNull()
		.references(() => user.id)
});

export const account = pgTable('account', {
	id: text('id').primaryKey(),
	accountId: text('accountId').notNull(),
	providerId: text('providerId').notNull(),
	userId: text('userId')
		.notNull()
		.references(() => user.id),
	accessToken: text('accessToken'),
	refreshToken: text('refreshToken'),
	idToken: text('idToken'),
	accessTokenExpiresAt: timestamp('accessTokenExpiresAt'),
	refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt'),
	scope: text('scope'),
	password: text('password'),
	createdAt: timestamp('createdAt').notNull(),
	updatedAt: timestamp('updatedAt').notNull()
});

export const verification = pgTable('verification', {
	id: text('id').primaryKey(),
	identifier: text('identifier').notNull(),
	value: text('value').notNull(),
	expiresAt: timestamp('expiresAt').notNull(),
	createdAt: timestamp('createdAt'),
	updatedAt: timestamp('updatedAt')
});

export const passkey = pgTable(
	'passkey',
	{
		id: text('id').primaryKey(),
		name: text('name'),
		publicKey: text('publicKey').notNull(),
		userId: text('userId')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		credentialID: text('credentialID').notNull(),
		counter: integer('counter').notNull(),
		deviceType: text('deviceType').notNull(),
		backedUp: boolean('backedUp').notNull(),
		transports: text('transports'),
		createdAt: timestamp('createdAt'),
		aaguid: text('aaguid')
	},
	(t) => [
		index('passkey_userId_idx').on(t.userId),
		index('passkey_credentialID_idx').on(t.credentialID)
	]
);

export const passkeyRelations = relations(passkey, ({ one }) => ({
	user: one(user, {
		fields: [passkey.userId],
		references: [user.id]
	})
}));

export const userRelations = relations(user, ({ many }) => ({
	routes: many(route),
	passkeys: many(passkey)
}));

export const route = pgTable(
	'route',
	{
		id: serial('id').primaryKey(),
		name: text('name').notNull(),
		stopLatitude: doublePrecision('stopLatitude'),
		stopLongitude: doublePrecision('stopLongitude'),
		stopRadius: integer('stopRadius').default(30).notNull(),
		userId: text('userId')
			.notNull()
			.references(() => user.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
		routeGroupId: integer('routeGroupId').references(() => routeGroup.id, {
			onDelete: 'set null',
			onUpdate: 'cascade'
		}),
		createdAt: timestamp('createdAt', { mode: 'date' }).defaultNow().notNull(),
		updatedAt: timestamp('updatedAt', { mode: 'date' })
			.defaultNow()
			.notNull()
			.$onUpdate(() => new Date())
	},
	(t) => ({
		userIdIdx: index('userId').on(t.userId),
		routeGroupIdIdx: index('routeGroupId').on(t.routeGroupId)
	})
);

export const routeRelations = relations(route, ({ one, many }) => ({
	user: one(user, {
		fields: [route.userId],
		references: [user.id]
	}),
	group: one(routeGroup, {
		fields: [route.routeGroupId],
		references: [routeGroup.id]
	}),
	trips: many(trip)
}));

export const routeGroup = pgTable(
	'route_group',
	{
		id: serial('id').primaryKey(),
		name: text('name').notNull(),
		userId: text('userId')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
		createdAt: timestamp('createdAt', { mode: 'date' }).defaultNow().notNull(),
		updatedAt: timestamp('updatedAt', { mode: 'date' })
			.defaultNow()
			.notNull()
			.$onUpdate(() => new Date())
	},
	(t) => ({
		userIdIdx: index('route_group_userId_idx').on(t.userId)
	})
);

export const routeGroupRelations = relations(routeGroup, ({ one, many }) => ({
	user: one(user, {
		fields: [routeGroup.userId],
		references: [user.id]
	}),
	routes: many(route)
}));

export const trip = pgTable('trip', {
	id: serial('id').primaryKey(),
	startTime: timestamp('startTime', { mode: 'date' }).defaultNow().notNull(),
	endTime: timestamp('endTime', { mode: 'date' }),
	startLocation: json('startLocation').default({}).notNull(),
	endLocation: json('endLocation').default({}).notNull(),
	path: json('path').default({}).notNull(),
	routeId: integer('routeId')
		.notNull()
		.references(() => route.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
	createdAt: timestamp('createdAt', { mode: 'date' }).defaultNow().notNull(),
	updatedAt: timestamp('updatedAt', { mode: 'date' })
		.defaultNow()
		.notNull()
		.$onUpdate(() => new Date())
});

export const tripRelations = relations(trip, ({ one }) => ({
	route: one(route, {
		fields: [trip.routeId],
		references: [route.id]
	})
}));
