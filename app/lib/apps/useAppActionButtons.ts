import { useMemo } from 'react';
import { Q } from '@nozbe/watermelondb';
import { shallowEqual } from 'react-redux';
import { combineLatest, EMPTY, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { useAppsStore } from './appsStore';
import { getIdForActionButton, type IAppActionButtonItem, type IAppActionButtonRoom } from './definitions';
import {
	applyAuthFilter,
	applyRoomFilter,
	collectPermissions,
	collectRoles,
	indexRoleIdsByName,
	type IAppActionButtonAuth
} from './filters';
import { translateAppKey } from './translations';
import database from '~/lib/database';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useObservable } from '~/lib/hooks/useObservable';
import log from '~/lib/methods/helpers/log';
import { getUserSelector } from '~/selectors/login';
import { type TPermissionModel } from '~/definitions/IPermission';
import { type TRoleModel } from '~/definitions/IRole';
import { type TSubscriptionModel } from '~/definitions/ISubscription';

type TAppActionButtonContext = { room: IAppActionButtonRoom } & Omit<IAppActionButtonAuth, 'userRoles'>;

export const useAppActionButtons = (rid?: string): IAppActionButtonItem[] => {
	const buttons = useAppsStore(state => state.actionButtons);
	const translations = useAppsStore(state => state.translations);
	const userRoles = useAppSelector(state => getUserSelector(state).roles || [], shallowEqual);
	const language = useAppSelector(state => getUserSelector(state).language);

	const permissionKey = JSON.stringify(collectPermissions(buttons));
	const roleKey = JSON.stringify(collectRoles(buttons));
	const hasButtons = buttons.length > 0;

	const context$ = useMemo(() => {
		if (!hasButtons) {
			return undefined;
		}

		const db = database.active;
		const permissionIds: string[] = JSON.parse(permissionKey);
		const roleRefs: string[] = JSON.parse(roleKey);
		const subscription$ = rid
			? db.get('subscriptions').query(Q.where('id', rid)).observeWithColumns(['t', 'roles', 'team_main', 'prid', 'uids'])
			: of([]);
		const permissions$ = permissionIds.length
			? db
					.get('permissions')
					.query(Q.where('id', Q.oneOf(permissionIds)))
					.observeWithColumns(['roles'])
			: of([]);

		const roles$ = roleRefs.length
			? db
					.get('roles')
					.query(Q.or(Q.where('id', Q.oneOf(roleRefs)), Q.where('name', Q.oneOf(roleRefs))))
					.observeWithColumns(['name'])
			: of([]);

		return combineLatest([subscription$, permissions$, roles$]).pipe(
			map(([subscriptions, permissionRecords, roleRecords]): TAppActionButtonContext => {
				const [sub] = subscriptions as TSubscriptionModel[];
				return {
					room: sub ?? {},
					roomRoles: new Set(sub?.roles),
					permissions: new Map((permissionRecords as TPermissionModel[]).map(record => [record.id, record.roles ?? []])),
					roleIdsByName: indexRoleIdsByName(roleRecords as TRoleModel[])
				};
			}),
			catchError(e => {
				log(e);
				return EMPTY;
			})
		);
	}, [hasButtons, rid, permissionKey, roleKey]);
	const filterContext = useObservable(context$);

	return useMemo(() => {
		if (!filterContext) {
			return [];
		}
		const { room, roomRoles, permissions, roleIdsByName } = filterContext;
		const auth = { userRoles: new Set(userRoles), roomRoles, permissions, roleIdsByName };
		return buttons
			.filter(button => (!rid || applyRoomFilter(button, room)) && applyAuthFilter(button, auth))
			.map(button => ({
				id: getIdForActionButton(button),
				label: translateAppKey({ appId: button.appId, key: button.labelI18n, translations, locale: language }),
				button
			}));
	}, [buttons, filterContext, rid, translations, userRoles, language]);
};
