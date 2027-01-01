import { Q } from '@nozbe/watermelondb';

import database from '../database';
import log from './helpers/log';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import sdk from '../services/sdk';
import { hasE2EEWarning } from '../encryption/utils';
import { store } from '../store/auxStore';

const withReadableSubscription = async (
	rid: string,
	markAsRead: (subscription: TSubscriptionModel, db: typeof database.active) => Promise<void>
): Promise<void> => {
	try {
		const { host } = sdk;
		const db = database.active;
		let subscription;
		try {
			subscription = await db.get('subscriptions').find(rid);
		} catch (e) {
			// Log a warning if the subscription is not found
			console.warn(`Subscription not found for rid: ${rid}. Skipping readMessages.`);
			return; // Exit the function early
		}

		if (sdk.host !== host) {
			return;
		}

		const { enabled: encryptionEnabled } = store.getState().encryption;

		if ('encrypted' in subscription) {
			const hasWarning = hasE2EEWarning({
				encryptionEnabled,
				E2EKey: subscription.E2EKey,
				roomEncrypted: subscription.encrypted
			});

			if (hasWarning) {
				console.log('Read messages skipped because of E2EE warning');
				return;
			}
		}

		await markAsRead(subscription, db);
	} catch (e) {
		log(e);
	}
};

const postRead = async (rid: string): Promise<void> => {
	// @ts-ignore
	await sdk.post('subscriptions.read', { rid });
};

const clearUnreadFields = (subscription: TSubscriptionModel, db: typeof database.active): Promise<void> =>
	db.write(async () => {
		await subscription
			.update((s: TSubscriptionModel) => {
				s.open = true;
				s.alert = false;
				s.unread = 0;
				s.userMentions = 0;
				s.groupMentions = 0;
			})
			.catch(() => undefined);
	});

export const sendRead = (rid: string): Promise<void> => withReadableSubscription(rid, () => postRead(rid));

export const clearUnread = (rid: string): Promise<void> => withReadableSubscription(rid, clearUnreadFields);

export const readMessages = (rid: string): Promise<void> =>
	withReadableSubscription(rid, async (subscription, db) => {
		await postRead(rid);
		await clearUnreadFields(subscription, db);
	});

export const observeUnread = (rid: string, onUnread: () => void): { unsubscribe: () => void } =>
	database.active
		.get('subscriptions')
		.query(Q.where('rid', rid), Q.where('alert', true))
		.observe()
		.subscribe(unreadSubscriptions => unreadSubscriptions.forEach(onUnread));
