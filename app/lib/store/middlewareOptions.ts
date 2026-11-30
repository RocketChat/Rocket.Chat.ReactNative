import { INQUIRY } from '~/actions/actionsTypes';

export const middlewareOptions = {
	thunk: false,
	serializableCheck: {
		ignoredActions: [INQUIRY.SUCCESS, INQUIRY.QUEUE_ADD, INQUIRY.QUEUE_UPDATE],
		ignoredActionPaths: ['err', 'error'],
		ignoredPaths: [
			'login.error',
			'rooms.errorMessage',
			'createChannel.error',
			'createDiscussion.error',
			'inquiry.error',
			'inquiry.queued'
		]
	}
};
