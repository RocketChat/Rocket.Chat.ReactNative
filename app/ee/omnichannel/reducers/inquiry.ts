import { type IOmnichannelRoom } from '~/definitions/IRoom';
import { type TApplicationActions } from '~/definitions/redux';
import { INQUIRY } from '~/actions/actionsTypes';

export interface IInquiry {
	enabled: boolean;
	queued: IOmnichannelRoom[];
	error: any;
}

export const initialState: IInquiry = {
	enabled: false,
	queued: [],
	error: {}
};

function upsertInquiry(queue: IOmnichannelRoom[], inquiry: IOmnichannelRoom) {
	const queued = queue.slice();
	let found = false;
	for (let index = 0; index < queued.length; index += 1) {
		if (queued[index]._id === inquiry._id) {
			queued[index] = inquiry;
			found = true;
		}
	}
	if (!found) {
		queued.push(inquiry);
	}
	return queued;
}

export default function inquiry(state = initialState, action: TApplicationActions): IInquiry {
	switch (action.type) {
		case INQUIRY.SUCCESS:
			return {
				...state,
				queued: action.inquiries
			};
		case INQUIRY.FAILURE:
			return {
				...state,
				error: action.error
			};
		case INQUIRY.SET_ENABLED:
			return {
				...state,
				enabled: action.enabled
			};
		case INQUIRY.QUEUE_UPSERT:
			return {
				...state,
				queued: upsertInquiry(state.queued, action.inquiry)
			};
		case INQUIRY.QUEUE_REMOVE:
			return {
				...state,
				queued: state.queued.filter(({ _id }) => _id !== action.inquiryId)
			};
		case INQUIRY.RESET:
			return initialState;
		default:
			return state;
	}
}
