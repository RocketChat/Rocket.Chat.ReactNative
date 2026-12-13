import '@appduct/react-native/auto';
import { jsonSchema, registerTool } from '@appduct/react-native';
import { Q } from '@nozbe/watermelondb';
import { first } from 'rxjs';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { appStart } from '~/actions/app';
import { hideActionSheetRef } from '~/containers/ActionSheet/Provider';
import { sendLoadingEvent } from '~/containers/Loading';
import { deepLinkingOpen } from '~/actions/deepLinking';
import { logout } from '~/actions/login';
import { selectServerClear } from '~/actions/server';
import { disconnect } from '~/lib/services/connect';
import database from '~/lib/database';
import { setDeviceLanguage } from '~/i18n';
import { SUBSCRIPTIONS_TABLE } from '~/lib/database/model/Subscription';
import { SERVERS_TABLE } from '~/lib/database/model/servers/Server';
import { SERVERS_HISTORY_TABLE } from '~/lib/database/model/ServersHistory';
import { removeServer } from '~/lib/methods/logout';
import { initialState as defaultSortPreferences } from '~/reducers/sortPreferences';
import { getIsMasterDetail } from '~/lib/hooks/useMasterDetail';
import { RootEnum } from '~/definitions/redux/TRootEnum';
import { type IApplicationState } from '~/definitions/redux';
import { type IPreferences } from '~/definitions/IPreferences';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import { normalizeDeepLinkingServerHost } from '~/lib/methods/helpers/normalizeDeepLinkingServerHost';
import { emitter } from '~/lib/methods/helpers/emitter';
import { supportSystemTheme } from '~/lib/methods/helpers/deviceInfo';
import { navigateToRoom } from '~/lib/methods/helpers/goRoom';
import Navigation from '~/lib/navigation/appNavigation';
import { clearCacheAndReconnect } from '~/lib/methods/clearCache';
import { getSubscriptionByRoomId } from '~/lib/database/services/Subscription';
import { store } from '~/lib/store/auxStore';
import { setAllPreferences, setPreference } from '~/actions/sortPreferences';
import { saveSortPreference } from '~/lib/methods/userPreferencesMethods';
import UserPreferences from '~/lib/methods/userPreferences';
import { darkThemes, lightThemes } from '~/lib/constants/colors';
import { initialTheme, saveThemePreference, type ThemePreferenceKey } from '~/lib/methods/helpers/theme';
import { DisplayMode, SortBy } from '~/lib/constants/constantDisplayMode';
import {
	ALERT_DISPLAY_TYPE_PREFERENCES_KEY,
	AUTOPLAY_GIFS_PREFERENCES_KEY,
	ROOM_MENTIONS_PREFERENCES_KEY,
	USER_MENTIONS_PREFERENCES_KEY
} from '~/lib/constants/keys';

const isLoggedInto = (server: string, state: IApplicationState) =>
	state.server.server === server && state.login.isAuthenticated && state.app.root === RootEnum.ROOT_INSIDE;

const waitForState = (isDone: (state: IApplicationState) => boolean, signal: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		const unsubscribe = store.subscribe(() => {
			if (isDone(store.getState())) {
				unsubscribe();
				resolve();
			}
		});
		signal.addEventListener('abort', () => {
			unsubscribe();
			reject(signal.reason);
		});
	});

const waitUntil = async (isDone: (state: IApplicationState) => boolean, signal: AbortSignal) => {
	if (!isDone(store.getState())) {
		await waitForState(isDone, signal);
	}
};

const hasRoot = (state: IApplicationState) => !!state.app.root;

const LOADING_ROOTS = [undefined, RootEnum.ROOT_LOADING, RootEnum.ROOT_LOADING_SHARE_EXTENSION];

const hasFinishedLoading = (state: IApplicationState) => !LOADING_ROOTS.includes(state.app.root);

const waitForAppStart = (signal: AbortSignal) =>
	waitUntil(state => hasFinishedLoading(state) && state.app.root !== RootEnum.ROOT_SHARE_EXTENSION, signal);

const waitForNavigatorReady = (signal: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		if (Navigation.navigationRef.current?.isReady()) {
			resolve();
			return;
		}
		const onReady = () => {
			emitter.off('navigationReady', onReady);
			resolve();
		};
		emitter.on('navigationReady', onReady);
		signal.addEventListener('abort', () => {
			emitter.off('navigationReady', onReady);
			reject(signal.reason);
		});
	});

const waitForNavigationState = async <T>(find: () => T | null, signal: AbortSignal) => {
	await waitForNavigatorReady(signal);
	const navigation = Navigation.navigationRef.current!;
	return new Promise<T>((resolve, reject) => {
		const resolveIfFound = () => {
			const found = find();
			if (found) {
				unsubscribe();
				resolve(found);
			}
		};
		const unsubscribe = navigation.addListener('state', resolveIfFound);
		signal.addEventListener('abort', () => {
			unsubscribe();
			reject(signal.reason);
		});
		resolveIfFound();
	});
};

const isRootRouteMounted =
	(...names: string[]) =>
	() =>
		!!Navigation.navigationRef.current?.getRootState()?.routes.some(route => names.includes(route.name));

const waitForInside = async (signal: AbortSignal) => {
	await waitForAppStart(signal);
	if (store.getState().app.root !== RootEnum.ROOT_INSIDE) {
		throw new Error('Not logged in to a workspace');
	}
	await waitForNavigationState(isRootRouteMounted('InsideStack', 'MasterDetailStack'), signal);
};

const showDrawer = () => Navigation.popTo('DrawerNavigator');

const openRoom = (room: TSubscriptionModel, isMasterDetail: boolean) => {
	if (!isMasterDetail) {
		showDrawer();
		Navigation.navigate('ChatsStackNavigator');
	}
	Navigation.popToTop(isMasterDetail);
	navigateToRoom({ item: room, isMasterDetail });
};

const waitForRoomsSync = (server: string, signal: AbortSignal) => {
	let roomsSyncStarted = false;
	return waitForState(state => {
		roomsSyncStarted ||= state.rooms.isFetching;
		return roomsSyncStarted && !state.rooms.isFetching && isLoggedInto(server, state);
	}, signal);
};

registerTool({
	name: 'login_with_token',
	description:
		'Log in to a workspace with a REST authToken, the same way the rocketchat://auth deep link does, without the "Sign in to this workspace?" confirmation. Resolves once the rooms list has synced.',
	timeoutMs: 60_000,
	inputSchema: jsonSchema<{ host: string; token: string }>({
		type: 'object',
		properties: {
			host: { type: 'string', description: 'Workspace host, e.g. mobile.qa.rocket.chat' },
			token: { type: 'string', description: 'authToken returned by POST /api/v1/login' }
		},
		required: ['host', 'token'],
		additionalProperties: false
	}),
	outputSchema: jsonSchema<{ server: string; username: string }>({
		type: 'object',
		properties: { server: { type: 'string' }, username: { type: 'string' } },
		required: ['server', 'username']
	}),
	handler: async ({ host, token }, { signal }) => {
		await waitForAppStart(signal);
		const server = normalizeDeepLinkingServerHost(host);
		if (!isLoggedInto(server, store.getState())) {
			const loggedInWithRoomsSynced = waitForRoomsSync(server, signal);
			store.dispatch(deepLinkingOpen({ host, token }, { skipLoginConsent: true }));
			await loggedInWithRoomsSynced;
		}
		return { server, username: store.getState().login.user.username ?? '' };
	}
});

type AppState = {
	root: string | null;
	server: string | null;
	connected: boolean;
	authenticated: boolean;
	username: string | null;
	roomsSyncing: boolean;
	route: string | null;
	rid: string | null;
	tmid: string | null;
};

type WaitCondition = 'connected' | 'rooms_synced' | 'route';

type GetAppStateInput = { until?: WaitCondition; screen?: string; rid?: string; timeoutMs?: number };

const stringOrNull = (value: unknown) => (typeof value === 'string' && value ? value : null);

const readAppState = (): AppState => {
	const { app, server, meteor, login, rooms } = store.getState();
	const route = Navigation.getCurrentRoute();
	const params = (route?.params ?? {}) as Record<string, unknown>;
	return {
		root: app.root ?? null,
		server: stringOrNull(server.server),
		connected: meteor.connected,
		authenticated: login.isAuthenticated,
		username: stringOrNull(login.user.username),
		roomsSyncing: rooms.isFetching,
		route: route?.name ?? null,
		rid: stringOrNull(params.rid),
		tmid: stringOrNull(params.tmid)
	};
};

const findRoute = (screen: string, rid: string | undefined) => {
	const route = Navigation.getCurrentRoute();
	const params = (route?.params ?? {}) as Record<string, unknown>;
	return route?.name === screen && (!rid || params.rid === rid) ? { route: route.name, rid: stringOrNull(params.rid) } : null;
};

const waitForRoute = (screen: string, rid: string | undefined, signal: AbortSignal) =>
	waitForNavigationState(() => findRoute(screen, rid), signal);

const isConnected = (state: IApplicationState) =>
	state.meteor.connected && state.login.isAuthenticated && state.app.root === RootEnum.ROOT_INSIDE;

const isRoomsSynced = (state: IApplicationState) => isConnected(state) && !state.rooms.isFetching && !state.rooms.failure;

const waitForSettledState = (isDone: (state: IApplicationState) => boolean, signal: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		let pendingCheck: ReturnType<typeof setTimeout> | undefined;
		const stop = () => {
			clearTimeout(pendingCheck);
			unsubscribe();
		};
		const check = () => {
			if (isDone(store.getState())) {
				stop();
				resolve();
			}
		};
		const unsubscribe = store.subscribe(() => {
			clearTimeout(pendingCheck);
			pendingCheck = setTimeout(check);
		});
		signal.addEventListener('abort', () => {
			stop();
			reject(signal.reason);
		});
		check();
	});

const waitForCondition = async ({ until, screen, rid }: GetAppStateInput, signal: AbortSignal) => {
	if (until === 'connected') {
		await waitForSettledState(isConnected, signal);
	} else if (until === 'rooms_synced') {
		await waitForSettledState(isRoomsSynced, signal);
	} else if (until === 'route' && screen) {
		await waitForRoute(screen, rid, signal);
	}
};

const withDeadline = async (
	description: string,
	timeoutMs: number,
	signal: AbortSignal,
	wait: (signal: AbortSignal) => Promise<void>
) => {
	const controller = new AbortController();
	const abort = () => controller.abort();
	signal.addEventListener('abort', abort);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timedOut = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(
			() =>
				reject(
					new Error(
						`Timed out after ${timeoutMs}ms waiting for ${description}. App state: ${JSON.stringify({ ...readAppState(), roomsSyncFailed: store.getState().rooms.failure })}`
					)
				),
			timeoutMs
		);
	});
	try {
		await Promise.race([wait(controller.signal), timedOut]);
	} finally {
		clearTimeout(timer);
		signal.removeEventListener('abort', abort);
		abort();
	}
};

const waitForReadableState = async (signal: AbortSignal) => {
	await waitUntil(hasRoot, signal);
	await waitForNavigatorReady(signal);
};

registerTool({
	name: 'get_app_state',
	description:
		'Read where the app is: root (outside, inside, loading...), workspace, connection, whether the session is authenticated, the stored user, whether the rooms list is syncing, and the current screen with its room (rid) and thread (tmid). Pass until to block first: connected (connected and authenticated), rooms_synced (rooms list synced for the current workspace) or route (screen focused, optionally with rid). On timeout it fails with the current state.',
	timeoutMs: 120_000,
	inputSchema: jsonSchema<GetAppStateInput>({
		type: 'object',
		properties: {
			until: { type: 'string', enum: ['connected', 'rooms_synced', 'route'], description: 'Condition to wait for' },
			screen: { type: 'string', description: 'Route name for until route, e.g. RoomView' },
			rid: { type: 'string', description: 'Room id the route must have, for until route' },
			timeoutMs: { type: 'number', minimum: 1, maximum: 110_000, description: 'How long to wait, 10000 by default' }
		},
		additionalProperties: false
	}),
	outputSchema: jsonSchema<AppState>({
		type: 'object',
		properties: {
			root: { type: ['string', 'null'] },
			server: { type: ['string', 'null'] },
			connected: { type: 'boolean' },
			authenticated: { type: 'boolean' },
			username: { type: ['string', 'null'] },
			roomsSyncing: { type: 'boolean' },
			route: { type: ['string', 'null'] },
			rid: { type: ['string', 'null'] },
			tmid: { type: ['string', 'null'] }
		},
		required: ['root', 'server', 'connected', 'authenticated', 'username', 'roomsSyncing', 'route', 'rid', 'tmid']
	}),
	handler: async (input, { signal }) => {
		if (input.until === 'route' ? !input.screen : input.screen || input.rid) {
			throw new Error('screen is required with until route, and screen and rid are only allowed with it');
		}
		if (!input.until) {
			await waitForReadableState(signal);
			return readAppState();
		}
		await withDeadline(
			input.until === 'route' ? `route ${input.screen}` : input.until,
			input.timeoutMs ?? 10_000,
			signal,
			async deadline => {
				await waitForReadableState(deadline);
				await waitForCondition(input, deadline);
			}
		);
		return readAppState();
	}
});

registerTool({
	name: 'clear_cache',
	description:
		'Clear the local cache of the current workspace, the same way Settings > Clear cache does, without the confirmation. Resolves once the rooms list has synced again.',
	timeoutMs: 60_000,
	inputSchema: jsonSchema<Record<string, never>>({ type: 'object', properties: {}, additionalProperties: false }),
	outputSchema: jsonSchema<{ server: string }>({
		type: 'object',
		properties: { server: { type: 'string' } },
		required: ['server']
	}),
	handler: async (_input, { signal }) => {
		await waitForAppStart(signal);
		const { server, version } = store.getState().server;
		if (!isLoggedInto(server, store.getState())) {
			throw new Error('Not logged in to a workspace');
		}
		const roomsSynced = waitForRoomsSync(server, signal);
		await clearCacheAndReconnect({ server, version, dispatch: store.dispatch });
		await roomsSynced;
		return { server };
	}
});

const waitForSubscription = (name: string, signal: AbortSignal) =>
	new Promise<TSubscriptionModel>((resolve, reject) => {
		const observation = database.active
			.get<TSubscriptionModel>(SUBSCRIPTIONS_TABLE)
			.query(Q.or(Q.where('name', name), Q.where('fname', name)), Q.take(1))
			.observe()
			.pipe(first(subscriptions => subscriptions.length > 0))
			.subscribe(([room]) => resolve(room));
		signal.addEventListener('abort', () => {
			observation.unsubscribe();
			reject(signal.reason);
		});
	});

registerTool({
	name: 'open_room',
	description:
		'Open a room the logged-in user is subscribed to, matched by its name or display name. Waits for the subscription to reach the local database, so a room created through the REST API just before can be opened.',
	timeoutMs: 30_000,
	inputSchema: jsonSchema<{ name: string }>({
		type: 'object',
		properties: {
			name: { type: 'string', description: 'Room name, display name or DM username, e.g. general or diego.mello2' }
		},
		required: ['name'],
		additionalProperties: false
	}),
	outputSchema: jsonSchema<{ rid: string; name: string; type: string }>({
		type: 'object',
		properties: { rid: { type: 'string' }, name: { type: 'string' }, type: { type: 'string' } },
		required: ['rid', 'name', 'type']
	}),
	handler: async ({ name }, { signal }) => {
		await waitForInside(signal);
		const subscription = await waitForSubscription(name, signal);
		openRoom(subscription, getIsMasterDetail());
		return { rid: subscription.rid, name: subscription.name, type: subscription.t };
	}
});

const phoneStackByScreen: Record<string, string> = {
	SettingsView: 'SettingsStackNavigator',
	LanguageView: 'SettingsStackNavigator',
	SecurityPrivacyView: 'SettingsStackNavigator',
	MediaAutoDownloadView: 'SettingsStackNavigator',
	AccessibilityAndAppearanceView: 'AccessibilityStackNavigator',
	DisplayPrefsView: 'AccessibilityStackNavigator',
	ThemeView: 'AccessibilityStackNavigator',
	ProfileView: 'ProfileStackNavigator',
	UserPreferencesView: 'ProfileStackNavigator',
	UserNotificationPrefView: 'ProfileStackNavigator',
	DirectoryView: 'ChatsStackNavigator'
};

const roomScreenParams: Record<string, (room: TSubscriptionModel, isMasterDetail: boolean) => object> = {
	RoomActionsView: room => ({ rid: room.rid, t: room.t, room, joined: true }),
	RoomInfoView: (room, isMasterDetail) => ({
		rid: room.rid,
		t: room.t,
		room: room.asPlain(),
		fromRid: room.rid,
		showCloseModal: isMasterDetail
	}),
	RoomMembersView: room => ({ rid: room.rid, room, joined: true }),
	NotificationPrefView: room => ({ rid: room.rid, room }),
	ThreadMessagesView: room => ({ rid: room.rid, t: room.t })
};

const supportedScreens = [...Object.keys(phoneStackByScreen), ...Object.keys(roomScreenParams)];

const openRoomScreen = async (screen: string, rid: string | undefined, isMasterDetail: boolean) => {
	if (!rid) {
		throw new Error(`${screen} needs a rid`);
	}
	const room = await getSubscriptionByRoomId(rid);
	if (!room) {
		throw new Error(`No subscribed room with rid ${rid}`);
	}
	openRoom(room, isMasterDetail);
	const params = roomScreenParams[screen](room, isMasterDetail);
	if (isMasterDetail) {
		Navigation.navigate('ModalStackNavigator', { screen, params });
	} else {
		Navigation.navigate(screen, params);
	}
};

registerTool({
	name: 'navigate',
	description:
		'Open a screen by route name and resolve with the focused route. Room screens open the room first and need its rid; omnichannel rooms are not supported.',
	inputSchema: jsonSchema<{ screen: string; rid?: string }>({
		type: 'object',
		properties: {
			screen: { type: 'string', enum: supportedScreens, description: 'Route name, e.g. SettingsView or RoomInfoView' },
			rid: { type: 'string', description: 'Room id, required by room screens' }
		},
		required: ['screen'],
		additionalProperties: false
	}),
	outputSchema: jsonSchema<{ route: string; rid: string | null }>({
		type: 'object',
		properties: { route: { type: 'string' }, rid: { type: ['string', 'null'] } },
		required: ['route', 'rid']
	}),
	handler: async ({ screen, rid }, { signal }) => {
		if (!supportedScreens.includes(screen)) {
			throw new Error(`Unsupported screen ${screen}. Supported: ${supportedScreens.join(', ')}`);
		}
		await waitForInside(signal);
		const isMasterDetail = getIsMasterDetail();
		const isRoomScreen = screen in roomScreenParams;
		if (isRoomScreen) {
			await openRoomScreen(screen, rid, isMasterDetail);
		} else if (isMasterDetail) {
			showDrawer();
			Navigation.navigate('ModalStackNavigator', { screen });
		} else {
			showDrawer();
			Navigation.navigate(phoneStackByScreen[screen], { screen, initial: false, pop: true });
		}
		return waitForRoute(screen, isRoomScreen ? rid : undefined, signal);
	}
});

type PreferenceValue = string | boolean;

type Preference = {
	values: PreferenceValue[];
	read: () => PreferenceValue;
	write: (value: PreferenceValue) => void;
};

const booleanValues = [true, false];

const sortPreference = (key: keyof IPreferences, values: PreferenceValue[]): Preference => ({
	values,
	read: () => store.getState().sortPreferences[key],
	write: value => {
		const preference = { [key]: value };
		store.dispatch(setPreference(preference));
		saveSortPreference(preference);
	}
});

const themePreference = <Key extends ThemePreferenceKey>(
	key: Key,
	values: ReturnType<typeof initialTheme>[Key][]
): Preference => ({
	values,
	read: () => initialTheme()[key],
	write: value => {
		const selection = values.find(option => option === value);
		if (selection) {
			saveThemePreference(key, selection);
		}
	}
});

const storedPreference = (key: string, defaultValue: PreferenceValue, values: PreferenceValue[]): Preference => ({
	values,
	read: () => {
		const stored = UserPreferences.getString(key);
		if (stored === null) {
			return defaultValue;
		}
		return typeof defaultValue === 'boolean' ? stored === 'true' : stored;
	},
	write: value => UserPreferences.setString(key, String(value))
});

const preferences: Record<string, Preference> = {
	displayMode: sortPreference('displayMode', [DisplayMode.Expanded, DisplayMode.Condensed]),
	showAvatar: sortPreference('showAvatar', booleanValues),
	sortBy: sortPreference('sortBy', [SortBy.Activity, SortBy.Alphabetical]),
	showUnread: sortPreference('showUnread', booleanValues),
	showFavorites: sortPreference('showFavorites', booleanValues),
	groupByType: sortPreference('groupByType', booleanValues),
	theme: themePreference('currentTheme', supportSystemTheme() ? ['automatic', 'light', 'dark'] : ['light', 'dark']),
	lightTheme: themePreference(
		'lightThemeId',
		lightThemes.map(({ id }) => id)
	),
	darkLevel: themePreference(
		'darkThemeId',
		darkThemes.map(({ id }) => id)
	),
	autoplayGifs: storedPreference(AUTOPLAY_GIFS_PREFERENCES_KEY, true, booleanValues),
	mentionsWithAtSymbol: storedPreference(USER_MENTIONS_PREFERENCES_KEY, false, booleanValues),
	roomsWithHashSymbol: storedPreference(ROOM_MENTIONS_PREFERENCES_KEY, false, booleanValues),
	alertDisplayType: storedPreference(ALERT_DISPLAY_TYPE_PREFERENCES_KEY, 'TOAST', ['TOAST', 'DIALOG'])
};

const preferenceNames = Object.keys(preferences);

type SetPreferenceOutput = { name: string; previous: PreferenceValue; value: PreferenceValue };

registerTool({
	name: 'set_preference',
	description: `Set one app preference the same way its settings screen does (Display, Theme, Accessibility and Appearance) and return the previous value, so calling it again with previous restores it. Omit value to only read it. Values: ${preferenceNames
		.map(name => `${name} (${preferences[name].values.join(' | ')})`)
		.join(', ')}.`,
	inputSchema: jsonSchema<{ name: string; value?: PreferenceValue }>({
		type: 'object',
		properties: {
			name: { type: 'string', enum: preferenceNames, description: 'Preference name, e.g. displayMode or theme' },
			value: { type: ['string', 'boolean'], description: 'New value; omit to read the current one' }
		},
		required: ['name'],
		additionalProperties: false
	}),
	outputSchema: jsonSchema<SetPreferenceOutput>({
		type: 'object',
		properties: {
			name: { type: 'string' },
			previous: { type: ['string', 'boolean'] },
			value: { type: ['string', 'boolean'] }
		},
		required: ['name', 'previous', 'value']
	}),
	handler: ({ name, value }) => {
		const preference = preferences[name];
		if (!preference) {
			throw new Error(`Unknown preference ${name}. Supported: ${preferenceNames.join(', ')}`);
		}
		const previous = preference.read();
		if (value === undefined) {
			return { name, previous, value: previous };
		}
		if (!preference.values.includes(value)) {
			throw new Error(`Invalid value ${JSON.stringify(value)} for ${name}. Allowed: ${preference.values.join(', ')}`);
		}
		preference.write(value);
		return { name, previous, value: preference.read() };
	}
});

const waitForLogout = (signal: AbortSignal) => waitForState(state => state.app.root === RootEnum.ROOT_OUTSIDE, signal);

const removeServersExcept = async (keptServer: string | null) => {
	const servers = await database.servers.get(SERVERS_TABLE).query().fetch();
	for (const { id } of servers) {
		if (id !== keptServer) {
			await removeServer({ server: id });
		}
	}
};

const clearServersHistory = async () => {
	const serversDatabase = database.servers;
	const history = await serversDatabase.get(SERVERS_HISTORY_TABLE).query().fetch();
	await serversDatabase.write(() => serversDatabase.batch(history.map(entry => entry.prepareDestroyPermanently())));
};

const remountOutside = async (signal: AbortSignal) => {
	store.dispatch(appStart({ root: RootEnum.ROOT_LOADING }));
	await waitForNavigationState(isRootRouteMounted('AuthLoading'), signal);
	store.dispatch(appStart({ root: RootEnum.ROOT_OUTSIDE }));
	await waitForNavigationState(isRootRouteMounted('OutsideStack'), signal);
};

const closeOverlays = () => {
	hideActionSheetRef();
	sendLoadingEvent({ visible: false });
};

const disconnectFromWorkspace = () => {
	disconnect();
	store.dispatch(selectServerClear());
};

const resetPreferences = async () => {
	UserPreferences.clearAll();
	setDeviceLanguage();
	store.dispatch(setAllPreferences(defaultSortPreferences));
	await AsyncStorage.clear();
};

registerTool({
	name: 'reset_app',
	description:
		'Return the running app to a first launch without restarting it: close open action sheets and loading overlays, log out of every workspace, remove their data and the workspace history, and clear stored preferences. Resolves on the add workspace screen.',
	timeoutMs: 60_000,
	inputSchema: jsonSchema<Record<string, never>>({ type: 'object', properties: {}, additionalProperties: false }),
	outputSchema: jsonSchema<{ root: string }>({
		type: 'object',
		properties: { root: { type: 'string' } },
		required: ['root']
	}),
	handler: async (_input, { signal }) => {
		await waitUntil(hasFinishedLoading, signal);
		closeOverlays();
		const { app, server } = store.getState();
		if (app.root === RootEnum.ROOT_INSIDE || app.root === RootEnum.ROOT_SHARE_EXTENSION) {
			await removeServersExcept(server.server);
			const loggedOut = waitForLogout(signal);
			store.dispatch(logout());
			await loggedOut;
		}
		disconnectFromWorkspace();
		await removeServersExcept(null);
		await clearServersHistory();
		await resetPreferences();
		await remountOutside(signal);
		return { root: RootEnum.ROOT_OUTSIDE };
	}
});
