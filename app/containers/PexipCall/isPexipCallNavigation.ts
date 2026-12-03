const getOrigin = (url: string): string | null => /^https?:\/\/[^/?#]+/i.exec(url)?.[0]?.toLowerCase() ?? null;

export const isPexipCallNavigation = (target: string, callUrls: (string | null | undefined)[]): boolean => {
	if (/^about:/i.test(target)) return true;
	const origin = getOrigin(target);
	return !!origin && callUrls.some(url => !!url && getOrigin(url) === origin);
};
