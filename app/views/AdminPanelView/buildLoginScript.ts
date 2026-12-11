const POLL_INTERVAL_MS = 50;
const MAX_ATTEMPTS = 200;

const isOnServer = (server: string) => `window.location.origin === new URL(${JSON.stringify(server)}).origin`;

export const buildLoginScript = ({ server, token }: { server: string; token: string }) => `
(function () {
	if (!(${isOnServer(server)})) {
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

export const buildStoreCredentialsScript = ({ server, userId, token }: { server: string; userId: string; token: string }) => `
(function () {
	if (!(${isOnServer(server)})) {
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
