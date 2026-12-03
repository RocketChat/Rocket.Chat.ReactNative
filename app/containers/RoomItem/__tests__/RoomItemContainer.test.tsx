import { act, render } from '@testing-library/react-native';
import { BehaviorSubject } from 'rxjs';

import RoomItemContainer from '..';
import { isRead } from '~/lib/methods/helpers/isRead';

jest.mock('../Touchable', () => {
	const { Text: MockText, View: MockView } = jest.requireActual('react-native');
	return ({ isRead: read, children }: { isRead: boolean; children: unknown }) => (
		<MockView>
			<MockText>{read ? 'read' : 'unread'}</MockText>
			{children}
		</MockView>
	);
});
jest.mock('../RoomItem', () => {
	const { Text: MockText } = jest.requireActual('react-native');
	return ({ name, unread }: { name: string; unread: number }) => <MockText>{`${name}:${unread}`}</MockText>;
});
jest.mock('../../ActionSheet/Provider', () => ({
	useActionSheet: () => ({ showActionSheet: jest.fn() })
}));
jest.mock('~/views/RoomsListView/hooks/useSidebarCategories', () => ({ useIsCustomCategoriesAvailable: () => false }));

const createRecord = () => {
	const changes = new BehaviorSubject<void>(undefined);
	const record = {
		rid: 'rid',
		t: 'c',
		name: 'general',
		fname: 'general',
		open: true,
		archived: false,
		alert: true,
		unread: 3,
		tunread: [],
		observe: () => changes,
		asPlain: () => ({ ...record })
	};
	return { record, changes };
};

const renderRow = (record: ReturnType<typeof createRecord>['record']) =>
	render(
		<RoomItemContainer
			item={record}
			onPress={jest.fn()}
			width={300}
			username='user'
			useRealName={false}
			showLastMessage
			showAvatar
			displayMode='expanded'
			getRoomTitle={room => room.fname}
			getRoomAvatar={() => ''}
			getIsRead={isRead}
			swipeEnabled
		/>
	);

describe('RoomItemContainer', () => {
	it('reflects in-place record updates after the record emits', () => {
		const { record, changes } = createRecord();
		const { getByText } = renderRow(record);
		expect(getByText('general:3')).toBeTruthy();
		expect(getByText('unread')).toBeTruthy();

		record.alert = false;
		record.unread = 0;
		record.fname = 'renamed';
		act(() => changes.next());

		expect(getByText('renamed:0')).toBeTruthy();
		expect(getByText('read')).toBeTruthy();
	});

	it('reflects an unread count change while the row stays unread', () => {
		const { record, changes } = createRecord();
		const { getByText } = renderRow(record);

		record.unread = 4;
		act(() => changes.next());

		expect(getByText('general:4')).toBeTruthy();
		expect(getByText('unread')).toBeTruthy();
	});

	it('unsubscribes from the record on unmount', () => {
		const { record, changes } = createRecord();
		const { unmount } = renderRow(record);
		unmount();
		expect(changes.observed).toBe(false);
	});
});
