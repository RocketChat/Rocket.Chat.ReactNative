import { createDiscussionRequest, createDiscussionSuccess, createDiscussionFailure } from '../actions/createDiscussion';
import { initialState } from './createDiscussion';
import { mockedStore } from './mockedStore';

describe('test reducer', () => {
	const discussion = { rid: 'discussion', t: 'c' } as const;

	it('should return initial state', () => {
		const { createDiscussion } = mockedStore.getState();
		expect(createDiscussion).toEqual(initialState);
	});

	it('should return correct createDiscussion state after dispatch createDiscussionRequest action', () => {
		mockedStore.dispatch(createDiscussionRequest({ prid: 'parent', t_name: 'Discussion', users: [] }));
		const { createDiscussion } = mockedStore.getState();
		expect(createDiscussion).toEqual({ isFetching: true, failure: false, error: {}, result: {} });
	});

	it('should return correct createDiscussion state after dispatch createDiscussionSuccess action', () => {
		mockedStore.dispatch(createDiscussionSuccess(discussion));
		const { createDiscussion } = mockedStore.getState();
		expect(createDiscussion).toEqual({ isFetching: false, failure: false, result: discussion, error: {} });
	});

	it('should return correct createDiscussion state after dispatch createDiscussionFailure action', () => {
		mockedStore.dispatch(createDiscussionFailure({ err: true }));
		const { createDiscussion } = mockedStore.getState();
		expect(createDiscussion).toEqual({
			isFetching: false,
			failure: true,
			result: discussion,
			error: { err: true }
		});
	});
});
