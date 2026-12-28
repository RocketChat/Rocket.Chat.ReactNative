import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { createMockedStore } from '~/reducers/mockedStore';
import { updateSettings } from '~/actions/settings';
import { selectServerSuccess } from '~/actions/server';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { ContentLayout } from '../ContentLayout';

jest.mock('../../Content', () => ({ __esModule: true, ContentByVariant: () => null }));
jest.mock('../../Attachments', () => ({ __esModule: true, default: () => null }));
jest.mock('../../Urls', () => ({ __esModule: true, default: () => null }));

const store = createMockedStore();
store.dispatch(selectServerSuccess({ server: 'https://open.rocket.chat', version: '', name: '' }));
store.dispatch(updateSettings('MapView_GMapsAPIKey', 'test-key'));

const renderLayout = (extra: Record<string, unknown>) => {
	const item = {
		id: 'msg-id',
		msg: '',
		u: { _id: 'author-id', username: 'rocket.cat' },
		...extra
	} as unknown as TAnyMessageModel;
	return render(
		<Provider store={store}>
			<MessageRoomProvider>
				<MessageProvider item={item}>
					<ContentLayout attachments={undefined} variant='markdown' />
				</MessageProvider>
			</MessageRoomProvider>
		</Provider>
	);
};

const mapSize = () => {
	const json = JSON.stringify(screen.toJSON());
	return json
		.match(/size=(\d+)x(\d+)/)
		?.slice(1)
		.map(Number);
};

describe('ContentLayout location width', () => {
	it('requests the static map at the width the message lays out to', () => {
		renderLayout({ location: { type: 'Point', coordinates: [10.5, 20.25] } });
		act(() => {
			fireEvent(screen.UNSAFE_root.findAll(node => node.props.onLayout)[0], 'layout', {
				nativeEvent: { layout: { width: 330, height: 0, x: 0, y: 0 } }
			});
		});

		expect(mapSize()).toEqual([330, 198]);
	});

	it('adds no width wrapper to a message without a location', () => {
		renderLayout({});

		expect(screen.UNSAFE_root.findAll(node => node.props.onLayout)).toHaveLength(0);
	});
});
