const CANCELLED_REQUEST_MESSAGES = ['fetch failed: Fetch request has been canceled', 'fetch failed: The operation was aborted.'];

export const isRequestCancelled = (error: Error & { code?: string }): boolean =>
	error.code === 'ERR_FETCH_REQUEST_CANCELED' ||
	error.name === 'AbortError' ||
	CANCELLED_REQUEST_MESSAGES.includes(error.message);
