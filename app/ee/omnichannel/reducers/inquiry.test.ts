import { inquiryQueueAdd, inquiryQueueRemove, inquiryQueueUpdate } from '../actions/inquiry';
import { mockedStore } from '~/reducers/mockedStore';
import { initialState } from './inquiry';
import { type IOmnichannelRoom, OmnichannelSourceType } from '~/definitions/IRoom';
import { SubscriptionType } from '~/definitions/ISubscription';

describe('test inquiry reduce', () => {
	const queued: IOmnichannelRoom = {
		_id: '_id',
		rid: 'rid',
		name: 'Rocket Chat',
		ts: new Date(),
		message: 'ola',
		status: 'queued',
		v: {
			_id: 'id-visitor',
			username: 'guest-24',
			token: '123456789',
			status: 'online'
		},
		t: SubscriptionType.OMNICHANNEL,
		queueOrder: '1',
		estimatedWaitingTimeQueue: '0',
		estimatedServiceTimeAt: new Date(),
		source: {
			type: OmnichannelSourceType.WIDGET,
			_updatedAt: new Date(),
			queuedAt: new Date()
		}
	};

	it('should return correct inquiry state after dispatch inquiryQueueAdd action', () => {
		mockedStore.dispatch(inquiryQueueAdd(queued));
		const { inquiry } = mockedStore.getState();
		expect(inquiry).toEqual({ ...initialState, queued: [queued] });
	});

	it('should update correct inquiry state after dispatch inquiryQueueUpdate action', () => {
		const modifiedQueued: IOmnichannelRoom = { ...queued, message: 'inquiryQueueUpdate' };
		mockedStore.dispatch(inquiryQueueUpdate(modifiedQueued));
		const { inquiry } = mockedStore.getState();
		expect(inquiry).toEqual({ ...initialState, queued: [modifiedQueued] });
	});

	it('should remove correct from queue in inquiry state after dispatch inquiryQueueRemove action', () => {
		mockedStore.dispatch(inquiryQueueRemove(queued._id));
		const { inquiry } = mockedStore.getState();
		expect(inquiry).toEqual(initialState);
	});
});
