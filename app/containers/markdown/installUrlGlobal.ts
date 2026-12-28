import { URL as WhatwgURL } from 'whatwg-url-without-unicode';

const canParse = (url: string, base?: string): boolean => {
	'worklet';
	try {
		new WhatwgURL(url, base);
		return true;
	} catch {
		return false;
	}
};

export const installUrlGlobal = (): void => {
	'worklet';
	if (typeof globalThis.URL?.canParse === 'function') {
		return;
	}
	globalThis.URL = Object.assign(WhatwgURL, { canParse });
};
