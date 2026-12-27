import parseQuery from './parseQuery';

const parseQuerySafely = (query: string) => {
	try {
		return parseQuery(query);
	} catch (error) {
		if (error instanceof URIError) {
			return null;
		}
		throw error;
	}
};

const parseDeepLinking = (url: string) => {
	if (url) {
		url = url.replace(/rocketchat:\/\/|https:\/\/go.rocket.chat\//, '');
		const regex = /^(room|auth|invite|shareextension)\?/;
		const match = url.match(regex);
		if (match) {
			const matchedPattern = match[1];
			const query = url.replace(regex, '').trim();

			if (query) {
				const parsedQuery = parseQuerySafely(query);
				if (parsedQuery) {
					return {
						...parsedQuery,
						type: matchedPattern === 'shareextension' ? matchedPattern : parsedQuery?.type
					};
				}
			}
		}
	}

	return null;
};

export default parseDeepLinking;
