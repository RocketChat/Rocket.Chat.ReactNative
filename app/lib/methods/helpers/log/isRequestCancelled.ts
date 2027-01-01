export const isRequestCancelled = (error: Error & { code?: string }): boolean =>
	error.code === 'ERR_FETCH_REQUEST_CANCELED' ||
	error.message === 'fetch failed: Fetch request has been canceled' ||
	error.name === 'AbortError';
