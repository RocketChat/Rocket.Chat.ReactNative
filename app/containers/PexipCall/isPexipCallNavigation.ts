const DEFAULT_PORTS: Record<string, string> = { http: '80', https: '443' };

const getOrigin = (url: string): string | null => {
	const match = /^(https?):\/\/([^/?#:]+)(?::(\d+))?(?=[/?#]|$)/i.exec(url);
	if (!match) return null;
	const scheme = match[1].toLowerCase();
	const port = match[3] && match[3] !== DEFAULT_PORTS[scheme] ? `:${match[3]}` : '';
	return `${scheme}://${match[2].toLowerCase()}${port}`;
};

export const isPexipCallNavigation = (target: string, callUrls: (string | null | undefined)[]): boolean => {
	if (/^(about|blob|data):/i.test(target)) return true;
	const origin = getOrigin(target);
	return !!origin && callUrls.some(url => !!url && getOrigin(url) === origin);
};
