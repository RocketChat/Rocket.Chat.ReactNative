import { isSameOrigin } from '~/lib/methods/helpers/getOrigin';

export const isPexipCallNavigation = (target: string, callUrls: (string | null | undefined)[]): boolean =>
	/^(about|blob|data):/i.test(target) || callUrls.some(url => !!url && isSameOrigin(target, url));
