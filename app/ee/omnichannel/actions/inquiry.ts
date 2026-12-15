import { type Action } from 'redux';

import { type Serialized } from '~/definitions/rest/helpers';
import { type IOmnichannelRoom } from '~/definitions/IRoom';
import { INQUIRY } from '~/actions/actionsTypes';

export type TQueuedInquiry = IOmnichannelRoom | Serialized<IOmnichannelRoom>;

interface IInquirySetEnabled extends Action {
	enabled: boolean;
}

interface IInquiryQueueAddAndUpdate extends Action {
	inquiry: IOmnichannelRoom;
}

interface IInquirySuccess extends Action {
	inquiries: TQueuedInquiry[];
}

interface IInquiryQueueRemove extends Action {
	inquiryId: string;
}

interface IInquiryFailure extends Action {
	error: unknown;
}

export type TActionInquiry = IInquirySetEnabled &
	IInquiryQueueAddAndUpdate &
	IInquirySuccess &
	IInquiryQueueRemove &
	IInquiryFailure;

export function inquirySetEnabled(enabled: boolean): IInquirySetEnabled {
	return {
		type: INQUIRY.SET_ENABLED,
		enabled
	};
}

export function inquiryReset(): Action {
	return {
		type: INQUIRY.RESET
	};
}

export function inquiryQueueAdd(inquiry: IOmnichannelRoom): IInquiryQueueAddAndUpdate {
	return {
		type: INQUIRY.QUEUE_ADD,
		inquiry
	};
}

export function inquiryQueueUpdate(inquiry: IOmnichannelRoom): IInquiryQueueAddAndUpdate {
	return {
		type: INQUIRY.QUEUE_UPDATE,
		inquiry
	};
}

export function inquiryQueueRemove(inquiryId: string): IInquiryQueueRemove {
	return {
		type: INQUIRY.QUEUE_REMOVE,
		inquiryId
	};
}

export function inquiryRequest(): Action {
	return {
		type: INQUIRY.REQUEST
	};
}

export function inquirySuccess(inquiries: TQueuedInquiry[]): IInquirySuccess {
	return {
		type: INQUIRY.SUCCESS,
		inquiries
	};
}

export function inquiryFailure(error: unknown): IInquiryFailure {
	return {
		type: INQUIRY.FAILURE,
		error
	};
}
