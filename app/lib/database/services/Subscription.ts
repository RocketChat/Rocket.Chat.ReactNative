import { Q } from '@nozbe/watermelondb';
import { catchError, defer, type Observable, of, switchMap } from 'rxjs';

import database from '..';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import { type TAppDatabase } from '../interfaces';
import { SUBSCRIPTIONS_TABLE } from '../model/Subscription';

const getCollection = (db: TAppDatabase) => db.get(SUBSCRIPTIONS_TABLE);

/**
 * Returns the WatermelonDB direct-message subscription for a username (`name` + type `d`), or null.
 * Skips the query when `username` is falsy.
 */
export const getDMSubscriptionByUsername = async (username: string): Promise<TSubscriptionModel | null> => {
	if (!username) {
		return null;
	}
	const db = database.active;
	const subCollection = getCollection(db);
	const rows = await subCollection.query(Q.where('name', username), Q.where('t', 'd'), Q.take(1)).fetch();
	return rows[0] ?? null;
};

export const getSubscriptionByRoomId = async (rid: string): Promise<TSubscriptionModel | null> => {
	const db = database.active;
	const subCollection = getCollection(db);
	try {
		const result = await subCollection.find(rid);
		return result;
	} catch (error) {
		return null;
	}
};

export const observeSubscriptionByRoomId = (rid: string): Observable<TSubscriptionModel | null> =>
	defer(() => getCollection(database.active).query(Q.where('id', rid)).observe()).pipe(
		switchMap(([subscription]) => (subscription ? subscription.observe() : of(null))),
		catchError(() => of(null))
	);
