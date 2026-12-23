import { type IItemData } from '~/containers/UIKit/MultiSelect';

export interface IForwardMessageViewSelectRoom {
	server: string;
	token: string;
	userId: string;
	selectedRooms: IItemData[];
	onRoomSelect: (rooms: IItemData[]) => void;
	disabled: boolean;
	blockUnauthenticatedAccess: boolean;
	serverVersion: string;
}

export interface IForwardMessageViewSearchResult {
	value: string;
	text: { text: string };
	imageUrl: string;
}
