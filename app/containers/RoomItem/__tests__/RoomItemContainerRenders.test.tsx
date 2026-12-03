import { act, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { BehaviorSubject } from 'rxjs';

import RoomItemContainer from '..';
import { isRead } from '~/lib/methods/helpers/isRead';
import { mockedStore } from '~/reducers/mockedStore';

const mockTouchableRender = jest.fn();

jest.mock('../Touchable', () => {
	const { createElement } = jest.requireActual('react');
	const { memo } = jest.requireActual('react');
	const { View } = jest.requireActual('react-native');
	return memo((props: { children: unknown; isRead: boolean; favorite: boolean }) => {
		mockTouchableRender(props);
		return createElement(View, null, props.children);
	});
});
jest.mock('../../ActionSheet/Provider', () => ({
	useActionSheet: () => ({ showActionSheet: jest.fn() })
}));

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
		f: false,
		tunread: [],
		lastMessage: { _id: 'message', msg: 'first', u: { _id: 'user', username: 'user' } },
		observe: () => changes,
		asPlain: () => ({ ...record })
	};
	return { record, changes };
};

const renderRow = (record: ReturnType<typeof createRecord>['record']) =>
	render(
		<Provider store={mockedStore}>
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
		</Provider>
	);

describe('RoomItemContainer swipe layer renders', () => {
	beforeEach(() => {
		mockTouchableRender.mockClear();
	});

	it('does not re-render the swipe layer when only the row content changes', () => {
		const { record, changes } = createRecord();
		const { getByText } = renderRow(record);
		const rendersAfterMount = mockTouchableRender.mock.calls.length;

		record.unread = 4;
		record.fname = 'renamed';
		record.lastMessage = { ...record.lastMessage, _id: 'next', msg: 'second' };
		act(() => changes.next());

		expect(getByText('renamed')).toBeTruthy();
		expect(mockTouchableRender).toHaveBeenCalledTimes(rendersAfterMount);
	});

	it('re-renders the swipe layer when the row becomes read', () => {
		const { record, changes } = createRecord();
		renderRow(record);

		record.alert = false;
		record.unread = 0;
		act(() => changes.next());

		expect(mockTouchableRender).toHaveBeenLastCalledWith(expect.objectContaining({ isRead: true }));
	});

	it('re-renders the swipe layer when the row is favorited', () => {
		const { record, changes } = createRecord();
		renderRow(record);

		record.f = true;
		act(() => changes.next());

		expect(mockTouchableRender).toHaveBeenLastCalledWith(expect.objectContaining({ favorite: true }));
	});
});
