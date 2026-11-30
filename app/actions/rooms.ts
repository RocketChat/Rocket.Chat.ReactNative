import { type Action } from 'redux';

import { ROOMS } from './actionsTypes';

export type IRoomsRequest = Action & {
	params: any;
};

export type ISetSearch = Action & {
	searchText: string;
};

export type IRoomsFailure = Action & {
	err: Record<string, any> | string;
};

export type IRoomsAction = IRoomsRequest & ISetSearch & IRoomsFailure;

export function roomsRequest(
	params: {
		allData: boolean;
	} = { allData: false }
): IRoomsRequest {
	return {
		type: ROOMS.REQUEST,
		params
	};
}

export function roomsSuccess(): Action {
	return {
		type: ROOMS.SUCCESS
	};
}

export function roomsFailure(err: string): IRoomsFailure {
	return {
		type: ROOMS.FAILURE,
		err
	};
}

export function roomsRefresh(): Action {
	return {
		type: ROOMS.REFRESH
	};
}
