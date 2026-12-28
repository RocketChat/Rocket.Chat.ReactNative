/**
 *
 * @example
 * parseQuery("host=open.rocket.chat&path=channel/general/thread/meRK2nfjR99MjLn55")
 * // the return will be
 * {
 * 	host: "open.rocket.chat",
 * 	path: "channel/general/thread/meRK2nfjR99MjLn55"
 * }
 */

export default function (query: string) {
	if (query.startsWith('url=')) {
		return { text: decodeURIComponent(query.replace('url=', '').trim()) };
	}

	return (/^[?#]/.test(query) ? query.slice(1) : query).split('&').reduce((params: { [key: string]: string }, param) => {
		const [key, ...parts] = param.split('=');
		const value = parts.join('=');
		params[key] = value ? decodeURIComponent(value.replace(/\+/g, ' ')) : '';
		return params;
	}, {});
}
