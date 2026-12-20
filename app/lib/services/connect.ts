import { Rocketchat as RocketchatClient } from '@rocket.chat/sdk';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { Q } from '@nozbe/watermelondb';

import log from '../methods/helpers/log';
import { setActiveUsers } from '~/actions/activeUsers';
import protectedFunction from '../methods/helpers/protectedFunction';
import database from '../database';
import { twoFactor } from './twoFactor/twoFactor';
import { store } from '../store/auxStore';
import { loginRequest, logout, setLoginServices, setUser } from '~/actions/login';
import { waitForLoginReady } from './waitForLoginReady';
import sdk, { type IStreamDataListener } from './sdk';
import { mediaSessionInstance } from './voip/MediaSessionInstance';
import { onAppsStreamData, useAppsStore } from '../apps/appsStore';
import { clearTriggers } from '../apps/actions';
import { pendingHangups } from './voip/pendingHangups';
import I18n from '~/i18n';
import { type ILoginCredentials, type ICredentialsPasswordAPI } from '~/definitions/ILoginCredentials';
import { type ILoggedUser } from '~/definitions/ILoggedUser';
import { STATUSES, type TUserStatus } from '~/definitions/TUserStatus';
import { connectRequest, connectSuccess, disconnect as disconnectAction } from '~/actions/connect';
import { updatePermission } from '~/actions/permissions';
import EventEmitter from '../methods/helpers/events';
import { updateSettings } from '~/actions/settings';
import { defaultSettings } from '../constants/defaultSettings';
import { unsubscribeRooms } from '../methods/subscribeRooms';
import { getSettings } from '../methods/getSettings';
import { onRolesChanged } from '../methods/getRoles';
import { setPresenceCap } from '../methods/getUsersPresence';
import { _setUser, type IActiveUsers, _setUserTimer, _activeUsers } from '../methods/setUser';
import { compareServerVersion } from '../methods/helpers/compareServerVersion';
import { isIOS } from '../methods/helpers/deviceInfo';
import { isSsl } from '../methods/helpers/isSsl';
import { onAbort } from '../methods/helpers/onAbort';
import { normalizeStatusExpiresAt } from '../methods/helpers/normalizeStatusExpiresAt';
import { fetchForWorkspace, withBasicAuth } from '../methods/serverBasicAuth';

interface IServices {
	[index: string]: string | boolean | undefined;
	_id: string;
	name: string;
	custom?: boolean;
	showButton?: boolean;
	buttonLabelText: string;
	service: string;
	hideButtonOnMobile?: boolean;
}

let connectingListener: any;
let connectedListener: any;
let closeListener: any;
let pendingHangupsConnectedListener: any;
let usersListener: any;
let notifyAllListener: any;
let rolesListener: any;
let userPresenceListener: Promise<IStreamDataListener> | undefined;
let notifyLoggedListener: any;
let appsListener: Promise<IStreamDataListener> | undefined;
let logoutListener: any;

function connect({ server, logoutOnError = false }: { server: string; logoutOnError?: boolean }): Promise<void> {
	return new Promise<void>(resolve => {
		// Check for running requests and abort them before connecting to the server
		abort();

		disconnect();
		database.setActiveDB(server);

		store.dispatch(connectRequest());

		[
			connectingListener,
			connectedListener,
			closeListener,
			pendingHangupsConnectedListener,
			usersListener,
			notifyAllListener,
			rolesListener,
			userPresenceListener,
			notifyLoggedListener,
			appsListener,
			logoutListener
		].forEach(listener => listener?.then(stopListener));

		unsubscribeRooms();

		EventEmitter.emit('INQUIRY_UNSUBSCRIBE');

		sdk.initialize(server);
		getSettings(server);

		sdk
			.connect()
			.then(() => {
				console.log('connected');
			})
			.catch((err: unknown) => {
				console.log('connect error', err);
			});

		let resumeRequested = false;
		let successNotified = false;

		connectingListener = sdk.onStreamData('connecting', () => {
			resumeRequested = false;
			successNotified = false;
			store.dispatch(connectRequest());
		});

		connectedListener = sdk.onStreamData('connected', () => {
			if (!successNotified) {
				successNotified = true;
				store.dispatch(connectSuccess());
			}
			if (resumeRequested) {
				return;
			}
			const { user } = store.getState().login;
			if (!user?.token) {
				return;
			}
			resumeRequested = true;
			store.dispatch(loginRequest({ resume: user.token }, logoutOnError));
		});

		// Tracks a real disconnect so the next `'connected'` can drain hangups the user tapped while
		// the WebSocket was unhealthy. Local to the closure so it resets per `connect()` call.
		let pendingHangupsDrainArmed = false;

		closeListener = sdk.onStreamData('close', () => {
			resumeRequested = false;
			successNotified = false;
			pendingHangupsDrainArmed = true;
			store.dispatch(disconnectAction());
		});

		pendingHangupsConnectedListener = sdk.onStreamData('connected', async () => {
			if (!pendingHangupsDrainArmed) return;
			pendingHangupsDrainArmed = false;
			if (pendingHangups.size === 0) return;
			try {
				await waitForLoginReady(5000);
				await mediaSessionInstance.drainPendingHangups();
			} catch (error) {
				log(error);
			}
		});

		usersListener = sdk.onStreamData(
			'users',
			protectedFunction((ddpMessage: any) => _setUser(ddpMessage))
		);

		notifyAllListener = sdk.onStreamData(
			'stream-notify-all',
			protectedFunction(async (ddpMessage: { fields: { args?: any; eventName: string } }) => {
				const { eventName } = ddpMessage.fields;
				if (/public-settings-changed/.test(eventName)) {
					const { _id, value } = ddpMessage.fields.args[1];
					const db = database.active;
					const settingsCollection = db.get('settings');

					// Check if the _id exists in defaultSettings
					if (defaultSettings.hasOwnProperty(_id)) {
						try {
							const settingsRecord = await settingsCollection.find(_id);
							// @ts-ignore
							const { type } = defaultSettings[_id];
							if (type) {
								await db.write(async () => {
									await settingsRecord.update(u => {
										// @ts-ignore
										u[type] = value;
									});
								});
							}
							store.dispatch(updateSettings(_id, value));

							if (_id === 'Presence_broadcast_disabled') {
								setPresenceCap(value);
							}
						} catch (e) {
							log(e);
						}
					} else {
						console.warn(`Setting with _id '${_id}' is not present in defaultSettings.`);
					}
				}
			})
		);

		rolesListener = sdk.onStreamData(
			'stream-roles',
			protectedFunction((ddpMessage: any) => onRolesChanged(ddpMessage))
		);

		appsListener = sdk.onStreamData('stream-apps', protectedFunction(onAppsStreamData));

		// RC 4.1
		userPresenceListener = sdk.onStreamData('stream-user-presence', (ddpMessage: { fields: { args?: any; uid?: any } }) => {
			const userStatus = ddpMessage.fields.args[0];
			const { uid } = ddpMessage.fields;
			const [, status, statusText, statusSource, statusExpiresAtRaw] = userStatus;
			const statusExpiresAt = normalizeStatusExpiresAt(statusExpiresAtRaw);
			const newStatus = { status: STATUSES[status], statusText, statusSource, statusExpiresAt };
			// @ts-ignore
			store.dispatch(setActiveUsers({ [uid]: newStatus }));

			const { user: loggedUser } = store.getState().login;
			if (loggedUser && loggedUser.id === uid) {
				// @ts-ignore
				store.dispatch(setUser(newStatus));
			}
		});

		notifyLoggedListener = sdk.onStreamData(
			'stream-notify-logged',
			protectedFunction(async (ddpMessage: { fields: { args?: any; eventName?: any } }) => {
				const { eventName } = ddpMessage.fields;

				// `user-status` event is deprecated after RC 4.1 in favor of `stream-user-presence/${uid}`
				if (/user-status/.test(eventName)) {
					_activeUsers.activeUsers = _activeUsers.activeUsers || {};
					if (!_setUserTimer.setUserTimer) {
						_setUserTimer.setUserTimer = setTimeout(() => {
							const activeUsersBatch = _activeUsers.activeUsers;
							// @ts-ignore
							store.dispatch(setActiveUsers(activeUsersBatch));
							_setUserTimer.setUserTimer = null;
							_activeUsers.activeUsers = {} as IActiveUsers;
							return null;
						}, 10000);
					}
					const userStatus = ddpMessage.fields.args[0];
					const [id, , status, statusText, statusSource, statusExpiresAtRaw] = userStatus;
					const statusExpiresAt = normalizeStatusExpiresAt(statusExpiresAtRaw);
					_activeUsers.activeUsers[id] = { status: STATUSES[status], statusText, statusSource, statusExpiresAt };

					const { user: loggedUser } = store.getState().login;
					if (loggedUser && loggedUser.id === id) {
						store.dispatch(setUser({ status: STATUSES[status], statusText, statusSource, statusExpiresAt }));
					}
				} else if (/updateAvatar/.test(eventName)) {
					const { username, etag } = ddpMessage.fields.args[0];

					// If it's the logged user, push the new etag through setUser so the
					// servers-DB logged-user record (observed by useAvatarETag) updates,
					// refreshing the avatar in ProfileView, SidebarView, etc.
					const { user: loggedUser } = store.getState().login;
					if (loggedUser?.username === username) {
						store.dispatch(setUser({ avatarETag: etag }));
					}

					const db = database.active;
					const userCollection = db.get('users');
					try {
						const [userRecord] = await userCollection.query(Q.where('username', Q.eq(username))).fetch();
						await db.write(async () => {
							await userRecord.update(u => {
								u.avatarETag = etag;
							});
						});
					} catch {
						// We can't create a new record since we don't receive the user._id
					}
				} else if (/permissions-changed/.test(eventName)) {
					const { _id, roles } = ddpMessage.fields.args[1];
					const db = database.active;
					const permissionsCollection = db.get('permissions');
					try {
						const permissionsRecord = await permissionsCollection.find(_id);
						await db.write(async () => {
							await permissionsRecord.update(u => {
								u.roles = roles;
							});
						});
						store.dispatch(updatePermission(_id, roles));
					} catch (err) {
						//
					}
				} else if (/Users:NameChanged/.test(eventName)) {
					const userNameChanged = ddpMessage.fields.args[0];
					const db = database.active;
					const userCollection = db.get('users');
					try {
						const userRecord = await userCollection.find(userNameChanged._id);
						await db.write(async () => {
							await userRecord.update(u => {
								Object.assign(u, userNameChanged);
							});
						});
					} catch {
						// User not found
						await db.write(async () => {
							await userCollection.create(u => {
								u._raw = sanitizedRaw({ id: userNameChanged._id }, userCollection.schema);
								Object.assign(u, userNameChanged);
							});
						});
					}
				}
			})
		);

		logoutListener = sdk.onStreamData('stream-force_logout', () => store.dispatch(logout(true)));

		resolve();
	});
}

function stopListener(listener: any): void {
	listener?.stop();
}

async function login(credentials: ILoginCredentials): Promise<ILoggedUser> {
	if (!sdk.isInitialized) {
		throw new Error('Cannot login before a server is selected');
	}
	// RC 0.64.0
	const currentLogin = await sdk.login(credentials);
	const serverVersion = store.getState().server.version;
	const result = currentLogin?.result;
	if (!result) {
		throw new Error('Login failed: missing login result');
	}

	let enableMessageParserEarlyAdoption = true;
	let showMessageInMainThread = false;
	if (compareServerVersion(serverVersion, 'lowerThan', '5.0.0')) {
		enableMessageParserEarlyAdoption = result.me.settings?.preferences?.enableMessageParserEarlyAdoption ?? true;
		showMessageInMainThread = result.me.settings?.preferences?.showMessageInMainThread ?? true;
	}

	const user: ILoggedUser = {
		id: result.userId,
		token: result.authToken,
		username: result.me.username,
		name: result.me.name,
		language: result.me.language,
		status: result.me.status as TUserStatus,
		statusText: result.me.statusText,
		customFields: result.me.customFields,
		statusLivechat: result.me.statusLivechat,
		emails: result.me.emails,
		roles: result.me.roles,
		avatarETag: result.me.avatarETag,
		showMessageInMainThread,
		enableMessageParserEarlyAdoption,
		alsoSendThreadToChannel: result.me.settings?.preferences?.alsoSendThreadToChannel,
		bio: result.me.bio,
		nickname: result.me.nickname,
		requirePasswordChange: result.me.requirePasswordChange,
		sidebarCategories: result.me.settings?.preferences?.sidebarCategories,
		settings: { preferences: { ...result.me.settings?.preferences } }
	};
	return user;
}

function toPasswordLogin(params: ILoginCredentials): ICredentialsPasswordAPI | undefined {
	if ('ldap' in params) {
		return { user: params.username, password: params.ldapPass };
	}
	if ('crowd' in params) {
		return { user: params.username, password: params.crowdPassword };
	}
	if ('password' in params) {
		return params;
	}
}

async function loginTOTP(params: ILoginCredentials, options?: { retryWithPassword?: boolean }): Promise<ILoggedUser> {
	try {
		return await login(params);
	} catch (e: any) {
		if (e.data?.error && (e.data.error === 'totp-required' || e.data.error === 'totp-invalid')) {
			const { details, error } = e.data;
			const code = await twoFactor({
				params,
				method: details?.method || 'totp',
				invalid: (details.error || error) === 'totp-invalid'
			});

			const passwordParams = options?.retryWithPassword ? toPasswordLogin(params) : undefined;
			if (passwordParams) {
				store.dispatch(setUser({ username: passwordParams.user || passwordParams.username }));

				return loginTOTP({ ...passwordParams, code: code?.twoFactorCode }, options);
			}

			return loginTOTP({
				totp: {
					login: params,
					code: code?.twoFactorCode
				}
			});
		}
		throw e;
	}
}

function loginWithPassword({ user, password }: { user: string; password: string }): Promise<ILoggedUser> {
	let params: ILoginCredentials = { user, password };
	const state = store.getState();

	if (state.settings.LDAP_Enable) {
		params = {
			username: user,
			ldapPass: password,
			ldap: true,
			ldapOptions: {}
		};
	} else if (state.settings.CROWD_Enable) {
		params = {
			username: user,
			crowdPassword: password,
			crowd: true
		};
	}

	return loginTOTP(params, { retryWithPassword: true });
}

async function loginOAuthOrSso(params: ILoginCredentials) {
	const result = await loginTOTP(params);
	store.dispatch(loginRequest({ resume: result.token }, false));
}

function abort(): void {
	if (sdk.isInitialized) {
		sdk.abort();
	}
}

function disconnect(): void {
	sdk.disconnect();
	mediaSessionInstance.reset();
	useAppsStore.getState().reset();
	clearTriggers();
}

async function getWebsocketInfo({
	server,
	signal
}: {
	server: string;
	signal?: AbortSignal;
}): Promise<{ success: true } | { success: false; message: string }> {
	const websocketSdk = new RocketchatClient({ host: server, protocol: 'ddp', useSsl: isSsl(server) });
	onAbort(signal, () => websocketSdk.disconnect());

	try {
		await withBasicAuth(server, () => websocketSdk.connect());
	} catch (err: any) {
		if (err.message && err.message.includes('400')) {
			return {
				success: false,
				message: I18n.t('Websocket_disabled', { contact: I18n.t('Contact_your_server_admin') })
			};
		}
	}

	websocketSdk.disconnect();

	return {
		success: true
	};
}

async function getLoginServices(server: string, signal?: AbortSignal) {
	try {
		const loginServicesResult = await fetchForWorkspace(server, `${server}/api/v1/settings.oauth`, { signal }).then(response =>
			response.json()
		);

		if (loginServicesResult.success && loginServicesResult.services) {
			const services: IServices[] = loginServicesResult.services;
			const loginServices = Object.fromEntries(
				services
					.filter(service => !isHiddenCustomService(service))
					.map(service => {
						const authType = determineAuthType(service);
						return {
							...service,
							name: authType === 'apple' ? 'apple' : service.name || service.buttonLabelText || service.service,
							authType
						};
					})
					.filter(service => service.authType !== 'not_supported' || service.hideButtonOnMobile)
					.map(service => [service._id, service])
			);
			store.dispatch(setLoginServices(loginServices));
		} else {
			store.dispatch(setLoginServices({}));
		}
	} catch (error) {
		if (signal?.aborted) {
			return;
		}
		console.log(error);
		store.dispatch(setLoginServices({}));
	}
}

const isHiddenCustomService = ({ custom, showButton }: IServices) => custom && showButton === false;

function determineAuthType(services: Pick<IServices, 'name' | 'custom' | 'service'>) {
	const { name, custom, service } = services;

	const authName = name || service;

	if (custom) {
		return 'oauth_custom';
	}

	if (service === 'saml') {
		return 'saml';
	}

	if (service === 'cas') {
		return 'cas';
	}

	if (authName === 'apple' && isIOS) {
		return 'apple';
	}

	// TODO: remove this after other oauth providers are implemented. e.g. Drupal, github_enterprise
	const availableOAuth = ['facebook', 'github', 'gitlab', 'google', 'linkedin', 'meteor-developer', 'twitter', 'wordpress'];
	return availableOAuth.includes(authName) ? 'oauth' : 'not_supported';
}

export {
	login,
	loginTOTP,
	loginWithPassword,
	loginOAuthOrSso,
	abort,
	connect,
	disconnect,
	getWebsocketInfo,
	stopListener,
	getLoginServices,
	determineAuthType,
	waitForLoginReady
};
