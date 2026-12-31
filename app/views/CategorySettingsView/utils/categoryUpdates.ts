import { type ISidebarCategory } from '~/definitions/IUser';

export const patchCategory = (
	categories: ISidebarCategory[],
	categoryId: string,
	patch: Partial<Omit<ISidebarCategory, '_id'>>
): ISidebarCategory[] => categories.map(category => (category._id === categoryId ? { ...category, ...patch } : category));

export const removeCategory = (categories: ISidebarCategory[], categoryId: string): ISidebarCategory[] =>
	categories.filter(category => category._id !== categoryId);

export const getRoomChanges = (initialRoomIds: string[], selectedRoomIds: string[]) => {
	const initialRooms = new Set(initialRoomIds);
	const selectedRooms = new Set(selectedRoomIds);
	return {
		addedRoomIds: selectedRoomIds.filter(rid => !initialRooms.has(rid)),
		removedRoomIds: initialRoomIds.filter(rid => !selectedRooms.has(rid))
	};
};
