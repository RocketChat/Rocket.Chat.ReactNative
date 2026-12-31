import type { IInvite } from '~/definitions/IInvite';
import type { IServerRoom } from '~/definitions/IRoom';
import type { Serialized } from '../helpers';

export type InvitesEndpoints = {
	listInvites: {
		GET: () => Array<IInvite>;
	};
	'removeInvite/:_id': {
		DELETE: () => void;
	};
	useInviteToken: {
		POST: (params: { token: string }) => {
			room: {
				rid: IServerRoom['_id'];
				prid: IServerRoom['prid'];
				fname: IServerRoom['fname'];
				name: IServerRoom['name'];
				t: IServerRoom['t'];
			};
		};
	};
	findOrCreateInvite: {
		POST: (params: { rid: string; days: number; maxUses: number }) => Serialized<IInvite> & { url: string };
	};
	validateInviteToken: {
		POST: (params: { token: string }) => { valid: boolean };
	};
};
