import { useState, useEffect, useRef } from 'react';
import { dequal } from 'dequal';
import { type Subscription } from 'rxjs';
import { createSelector } from 'reselect';
import { shallowEqual } from 'react-redux';
import orderBy from 'lodash/orderBy';

import { type TSupportedPermissions } from '~/reducers/permissions';
import { type IApplicationState } from '~/definitions/redux';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import { getUserSelector } from '~/selectors/login';
import { useAppSelector } from './useAppSelector';
import { getSubscriptionByRoomId } from '../database/services/Subscription';

export const getPermissionsSelector = createSelector(
	[(state: IApplicationState) => state.permissions, (_state: any, permissionsArray: TSupportedPermissions[]) => permissionsArray],
	(permissions, permissionsArray) => permissionsArray.map(p => permissions[p])
);

const useSubscriptionRoles = (rid?: string): TSubscriptionModel['roles'] => {
	const [subscriptionRoles, setSubscriptionRoles] = useState<TSubscriptionModel['roles']>([]);
	const subscriptionRoleRef = useRef<TSubscriptionModel['roles']>([]);

	useEffect(() => {
		// A pending lookup for a previous Room must never update the current one's roles.
		let cancelled = false;
		let subSubscription: Subscription | undefined;

		const clearRoles = () => {
			if (subscriptionRoleRef.current?.length) {
				subscriptionRoleRef.current = [];
				setSubscriptionRoles([]);
			}
		};

		if (!rid) {
			clearRoles();
			return;
		}

		getSubscriptionByRoomId(rid).then(sub => {
			if (cancelled) {
				return;
			}
			if (!sub) {
				// Preview Mode Rooms have no Subscription, so they add no roles.
				clearRoles();
				return;
			}
			const observable = sub.observe();
			subSubscription = observable.subscribe(s => {
				const newRoles = orderBy(s.roles);
				if (!dequal(subscriptionRoleRef.current, newRoles)) {
					subscriptionRoleRef.current = newRoles;
					setSubscriptionRoles(newRoles);
				}
			});
		});

		return () => {
			cancelled = true;
			if (subSubscription && subSubscription?.unsubscribe) {
				subSubscription.unsubscribe();
			}
		};
	}, [rid]);

	return subscriptionRoles;
};

export function usePermissions(permissions: TSupportedPermissions[], rid?: string): boolean[] {
	const userRoles = useAppSelector(state => getUserSelector(state).roles || [], shallowEqual);
	const permissionsRedux = useAppSelector(state => getPermissionsSelector(state, permissions), shallowEqual);
	const subscriptionRoles = useSubscriptionRoles(rid);

	const mergedRoles = new Set([...(subscriptionRoles || []), ...userRoles]);
	return permissionsRedux.map(permission => (permission ?? []).some(r => mergedRoles.has(r)));
}
