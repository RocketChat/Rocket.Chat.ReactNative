import { URL } from 'react-native-url-polyfill';

import { getOrigin } from './getOrigin';
import { isImageBase64 } from '../isImageBase64';
import { store } from '~/lib/store/auxStore';

// Query params that authenticate a protected file; they never name a different file.
export const AUTH_QUERY_PARAMS = { token: 'rc_token', userId: 'rc_uid' } as const;

function setParamInUrl({ url, token, userId }: { url: string; token: string; userId: string }) {
	const urlObj = new URL(url);
	urlObj.searchParams.set(AUTH_QUERY_PARAMS.token, token);
	urlObj.searchParams.set(AUTH_QUERY_PARAMS.userId, userId);
	return urlObj.toString();
}

export const encodeAttachmentUrl = (url: string): string => {
	try {
		return new URL(url).toString();
	} catch {
		return url;
	}
};

const getCdnPrefix = (): string => {
	const cdnPrefix = (store.getState().settings.CDN_PREFIX as string | undefined)?.trim().replace(/\/+$/, '');
	return cdnPrefix && getOrigin(cdnPrefix) ? cdnPrefix : '';
};

export const formatAttachmentUrl = (
	attachmentUrl: string | undefined,
	userId: string,
	token: string,
	server: string,
	originalUrl?: string | null
): string => {
	if (!attachmentUrl) {
		return '';
	}
	if (isImageBase64(attachmentUrl) || attachmentUrl.startsWith('file://')) {
		return attachmentUrl;
	}

	const { FileUpload_ProtectFiles: protectFiles, Site_Url: siteUrl } = store.getState().settings;
	const cdnPrefix = getCdnPrefix();
	const trustedOrigins = [getOrigin(server), getOrigin(cdnPrefix), getOrigin((siteUrl as string | undefined) ?? '')].filter(
		Boolean
	);
	const isTrusted = (url: string) => {
		const origin = getOrigin(url);
		return !!origin && trustedOrigins.includes(origin);
	};

	const isAbsolute = /^https?:\/\//i.test(attachmentUrl);
	const originalOrigin = originalUrl ? getOrigin(originalUrl) : null;
	if (isAbsolute && originalUrl && originalOrigin && !trustedOrigins.includes(originalOrigin)) {
		return encodeAttachmentUrl(originalUrl);
	}
	const url = isAbsolute ? attachmentUrl : `${cdnPrefix || server}/${attachmentUrl.replace(/^\/+/, '')}`;
	if (!isTrusted(url)) {
		return encodeAttachmentUrl(url);
	}
	return protectFiles ? setParamInUrl({ url, token, userId }) : encodeAttachmentUrl(url);
};
