import parseQuery from './parseQuery';

const parseDeepLinking = (url: string) => {
	if (!url) {
		return null;
	}

	url = url.replace(/rocketchat:\/\/|https:\/\/go.rocket.chat\//, '');
	const regex = /^(room|auth|invite|shareextension)\?/;
	const match = url.match(regex);
	if (!match) {
		return null;
	}

	const query = url.replace(regex, '').trim();
	if (!query) {
		return null;
	}

	try {
		const parsedQuery = parseQuery(query);
		return {
			...parsedQuery,
			type: match[1] === 'shareextension' ? match[1] : parsedQuery?.type
		};
	} catch (error) {
		if (error instanceof URIError) {
			return null;
		}
		throw error;
	}
};

export default parseDeepLinking;
