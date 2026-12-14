import { URL } from 'react-native-url-polyfill';
import * as uri from 'uri-js';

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

const parseAddress = (url: string): { origin: string; address: string } | null => {
	try {
		const { origin, pathname } = new URL(uri.serialize(uri.parse(url)));
		return { origin, address: `${origin}${pathname.replace(/\/$/, '')}` };
	} catch {
		return null;
	}
};

export type CasCallbackMessage = { href: string; credentialToken: unknown };

export const parseCasCallbackMessage = (data: string): CasCallbackMessage | null => {
	try {
		const message = JSON.parse(data);
		if (!message || message.type !== CAS_CALLBACK_MESSAGE || typeof message.href !== 'string') {
			return null;
		}
		return { href: message.href, credentialToken: message.credentialToken };
	} catch {
		return null;
	}
};

export const isCallbackForAttempt = (message: CasCallbackMessage, ssoToken: string): boolean =>
	parseAddress(message.href)?.address.endsWith(`/_cas/${ssoToken}`) ?? false;

const isFromCallbackPage = (pageUrl: string, href: string, callbackUrl: string): boolean => {
	const callback = parseAddress(callbackUrl);
	if (!callback || parseAddress(href)?.address !== callback.address) {
		return false;
	}
	const page = parseAddress(pageUrl);
	return page?.address === callback.address || page?.address === callback.origin;
};

export const getCasCredentialToken = ({
	pageUrl,
	message,
	server,
	ssoToken
}: {
	pageUrl: string;
	message: CasCallbackMessage;
	server: string;
	ssoToken: string;
}): string | null => {
	if (!isFromCallbackPage(pageUrl, message.href, getCasCallbackUrl(server, ssoToken))) {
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
