import type Model from '@nozbe/watermelondb/Model';

export interface IPermission {
	_id: string;
	roles: string[];
	_updatedAt: Date | string;
}

export type TPermissionModel = Omit<IPermission, '_updatedAt'> & { _updatedAt: Date | null } & Model;
