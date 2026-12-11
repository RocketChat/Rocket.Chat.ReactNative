import { URL } from 'react-native-url-polyfill';

export const CAS_CALLBACK_MESSAGE = 'rc-cas-callback';

export const casCallbackScript = `
if (window.location.pathname.indexOf('/_cas/') !== -1) {
	window.ReactNativeWebView.postMessage(JSON.stringify({
		type: '${CAS_CALLBACK_MESSAGE}',
		href: window.location.href,
		credentialToken: document.documentElement.getAttribute('data-rc-cas-token')
	}));
}
true;
`;

const CREDENTIAL_TOKEN_REGEX = /^[A-Za-z0-9_-]+$/;

export const getCasCallbackUrl = (server: string, ssoToken: string): string => `${server}/_cas/${ssoToken}`;

const getOrigin = (url: string): string | null => {
	try {
		return new URL(url).origin.toLowerCase();
	} catch {
		return null;
	}
};

const getOriginAndPath = (url: string): string | null => {
	try {
		const { origin, pathname } = new URL(url);
		return `${origin.toLowerCase()}${pathname.replace(/\/$/, '')}`;
	} catch {
		return null;
	}
};

const parseMessage = (data: string): { credentialToken?: unknown; href?: unknown } | null => {
	try {
		const message = JSON.parse(data);
		if (!message || typeof message !== 'object' || message.type !== CAS_CALLBACK_MESSAGE) {
			return null;
		}
		return message;
	} catch {
		return null;
	}
};

export const isCasCallbackMessage = (data: string): boolean => parseMessage(data) !== null;

export const getCasCredentialToken = ({
	pageUrl,
	data,
	server,
	ssoToken
}: {
	pageUrl: string;
	data: string;
	server: string;
	ssoToken: string;
}): string | null => {
	const message = parseMessage(data);
	if (!message || typeof message.href !== 'string') {
		return null;
	}
	const callbackUrl = getCasCallbackUrl(server, ssoToken);
	const callbackPath = getOriginAndPath(callbackUrl);
	if (!callbackPath || getOriginAndPath(message.href) !== callbackPath || getOrigin(pageUrl) !== getOrigin(callbackUrl)) {
		return null;
	}
	const { credentialToken } = message;
	if (credentialToken === null || credentialToken === undefined || credentialToken === '') {
		return ssoToken;
	}
	if (typeof credentialToken === 'string' && CREDENTIAL_TOKEN_REGEX.test(credentialToken)) {
		return credentialToken;
	}
	return null;
};
