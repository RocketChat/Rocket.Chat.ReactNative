import * as uri from 'uri-js';

import { getOrigin } from '~/lib/methods/helpers/getOrigin';

const POLL_INTERVAL_MS = 50;
const MAX_ATTEMPTS = 200;

type TCredentials = { origin: string; userId: string; token: string };

export const getServerOrigin = (server: string) => getOrigin(uri.serialize(uri.parse(server)));

const isOnOrigin = (origin: string) => `window.location.origin === ${JSON.stringify(origin)}`;

export const buildLoginScript = ({ origin, token }: TCredentials) => `
(function () {
	if (!(${isOnOrigin(origin)})) {
		return;
	}
	var attempts = 0;
	function login() {
		if (window.Meteor && window.Meteor.loginWithToken) {
			window.Meteor.loginWithToken(${JSON.stringify(token)}, function () {});
			return;
		}
		attempts += 1;
		if (attempts < ${MAX_ATTEMPTS}) {
			setTimeout(login, ${POLL_INTERVAL_MS});
		}
	}
	login();
})();
true;
`;

export const buildStoreCredentialsScript = ({ origin, userId, token }: TCredentials) => `
(function () {
	if (!(${isOnOrigin(origin)})) {
		return;
	}
	try {
		window.localStorage.setItem('Meteor.userId', ${JSON.stringify(userId)});
		window.localStorage.setItem('Meteor.loginToken', ${JSON.stringify(token)});
		window.localStorage.removeItem('Meteor.loginTokenExpires');
	} catch (e) {}
})();
true;
`;
