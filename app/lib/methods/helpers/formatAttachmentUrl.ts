import { URL } from 'react-native-url-polyfill';

import { getOrigin } from './getOrigin';
import { isImageBase64 } from '../isImageBase64';
import { store } from '~/lib/store/auxStore';

function setParamInUrl({ url, token, userId }: { url: string; token: string; userId: string }) {
	const urlObj = new URL(url);
	urlObj.searchParams.set('rc_token', token);
	urlObj.searchParams.set('rc_uid', userId);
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

// Origins that serve the workspace's own files: the server, its CDN prefix and its Site_Url.
export const isWorkspaceUrl = (url: string, server: string): boolean => {
	const { Site_Url: siteUrl } = store.getState().settings;
	const workspaceOrigins = [
		getOrigin(server),
		getOrigin(getCdnPrefix()),
		getOrigin((siteUrl as string | undefined) ?? '')
	].filter(Boolean);
	const origin = getOrigin(url);
	return !!origin && workspaceOrigins.includes(origin);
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

	const { FileUpload_ProtectFiles: protectFiles } = store.getState().settings;
	const cdnPrefix = getCdnPrefix();

	const isAbsolute = /^https?:\/\//i.test(attachmentUrl);
	if (isAbsolute && originalUrl && getOrigin(originalUrl) && !isWorkspaceUrl(originalUrl, server)) {
		return encodeAttachmentUrl(originalUrl);
	}
	const url = isAbsolute ? attachmentUrl : `${cdnPrefix || server}/${attachmentUrl.replace(/^\/+/, '')}`;
	if (!isWorkspaceUrl(url, server)) {
		return encodeAttachmentUrl(url);
	}
	return protectFiles ? setParamInUrl({ url, token, userId }) : encodeAttachmentUrl(url);
};
