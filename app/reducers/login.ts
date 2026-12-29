import { dequal } from 'dequal';

import * as types from '../actions/actionsTypes';
import { type TActionsLogin } from '../actions/login';
import { type IUser } from '../definitions/IUser';
import { type TUserStatus } from '../definitions/TUserStatus';

export interface IUserLogin {
	id: string;
	token: string;
	username: string;
	name: string;
	language?: string;
	status: TUserStatus;
	statusText: string;
	roles: string[];
	avatarETag?: string;
	showMessageInMainThread: boolean;
	enableMessageParserEarlyAdoption: boolean;
	emails: Record<string, any>[];
	customFields: Record<string, string>;
	settings?: Record<string, string>;
}

export interface ILogin {
	user: Partial<IUser>;
	isLocalAuthenticated: boolean;
	isAuthenticated: boolean;
	isFetching: boolean;
	error: Record<string, any>;
	services: Record<string, any>;
	failure: boolean;
}

const isSubsetOf = (fields: Partial<IUser>, user: Partial<IUser>) =>
	Object.entries(fields).every(([key, value]) => dequal(user[key as keyof IUser], value));

const startsNewSession = (fields: Partial<IUser>, user: Partial<IUser>) => !!fields.token && fields.token !== user.token;

const userAfterLogin = (previous: Partial<IUser>, loggedIn: Partial<IUser>) => (dequal(previous, loggedIn) ? previous : loggedIn);

export const initialState: ILogin = {
	isLocalAuthenticated: true,
	isAuthenticated: false,
	isFetching: false,
	user: {},
	error: {},
	services: {},
	failure: false
};

export default function login(state = initialState, action: TActionsLogin): ILogin {
	switch (action.type) {
		case types.APP.INIT:
			return initialState;
		case types.LOGIN.REQUEST:
			return {
				...state,
				isFetching: true,
				isAuthenticated: false,
				failure: false,
				error: {}
			};
		case types.LOGIN.SUCCESS:
			return {
				...state,
				isFetching: false,
				isAuthenticated: true,
				user: userAfterLogin(state.user, action.user),
				failure: false,
				error: {}
			};
		case types.LOGIN.FAILURE:
			return {
				...state,
				isFetching: false,
				isAuthenticated: false,
				failure: true,
				error: action.err
			};
		case types.LOGOUT:
			return initialState;
		case types.USER.SET:
			if (isSubsetOf(action.user, state.user)) {
				return state;
			}
			return {
				...state,
				user: startsNewSession(action.user, state.user) ? action.user : { ...state.user, ...action.user }
			};
		case types.USER.CLEAR:
			return {
				...state,
				user: {},
				isAuthenticated: false,
				isLocalAuthenticated: false
			};
		case types.LOGIN.SET_SERVICES:
			return {
				...state,
				services: {
					...action.data
				}
			};
		case types.LOGIN.SET_PREFERENCE:
			return {
				...state,
				user: {
					...state.user,
					settings: state.user?.settings
						? {
								...state.user?.settings,
								preferences: state.user?.settings?.preferences
									? { ...state.user.settings.preferences, ...action.preference }
									: { ...action.preference }
							}
						: { profile: {}, preferences: {} }
				}
			};
		case types.LOGIN.SET_LOCAL_AUTHENTICATED:
			return {
				...state,
				isLocalAuthenticated: action.isLocalAuthenticated
			};
		case types.DELETE_ACCOUNT:
			return {
				...state,
				isLocalAuthenticated: false
			};
		default:
			return state;
	}
}
