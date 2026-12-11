import { getOrigin } from '~/lib/methods/helpers/getOrigin';

const POLL_INTERVAL_MS = 50;
const MAX_ATTEMPTS = 200;

interface ISessionSeed {
	baseUrl: string;
	userId?: string;
	token?: string;
}

export const buildSessionSeedScript = ({ baseUrl, userId, token }: ISessionSeed) => `
(function () {
	var workspaceOrigin = ${JSON.stringify(getOrigin(baseUrl))};
	var userId = ${JSON.stringify(userId ?? '')};
	var token = ${JSON.stringify(token ?? '')};
	if (!workspaceOrigin || !userId || !token || location.origin.toLowerCase() !== workspaceOrigin) {
		return;
	}
	try {
		localStorage.setItem('Meteor.userId', userId);
		localStorage.setItem('Meteor.loginToken', token);
	} catch (e) {
	}
})();
true;
`;

export const buildLoginScript = (token?: string) => `
(function () {
	var attempts = 0;
	function login() {
		if (typeof Meteor !== 'undefined' && Meteor.loginWithToken) {
			Meteor.loginWithToken(${JSON.stringify(token ?? '')}, function () {});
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
