import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { Image as ExpoImage } from 'expo-image';

import { createMockedStore } from '~/reducers/mockedStore';
import { updateSettings } from '~/actions/settings';
import { selectServerSuccess } from '~/actions/server';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { Location } from '../Location';

const layOut = (width: number) =>
	act(() => {
		fireEvent(screen.UNSAFE_root.findAll(node => node.props.onLayout)[0], 'layout', {
			nativeEvent: { layout: { width, height: 0, x: 0, y: 0 } }
		});
	});

const renderLocation = ({ server = 'https://ws.example', key = 'KEY' } = {}) => {
	const store = createMockedStore();
	store.dispatch(selectServerSuccess({ server, version: '', name: '' }));
	store.dispatch(updateSettings('MapView_GMapsAPIKey', key));
	const item = {
		id: 'msg-id',
		msg: '',
		u: { _id: 'author-id', username: 'rocket.cat' },
		location: { type: 'Point', coordinates: [10.5, 20.25] }
	} as unknown as TAnyMessageModel;
	const result = render(
		<Provider store={store}>
			<MessageRoomProvider>
				<MessageProvider item={item}>
					<Location />
				</MessageProvider>
			</MessageRoomProvider>
		</Provider>
	);
	layOut(300);
	return result;
};

const imageHeaders = () => screen.UNSAFE_getByType(ExpoImage).props.source.headers as Record<string, string>;

describe('Location card Referer and key', () => {
	it.each(['https://ws.example', 'https://ws.example/', 'https://ws.example//'])(
		'sends Referer "https://ws.example/" for workspace %p',
		server => {
			renderLocation({ server });

			expect(imageHeaders()).toEqual({ Referer: 'https://ws.example/' });
		}
	);

	it('shows the "View location" link, not an image, for a whitespace-only key', () => {
		renderLocation({ key: '   ' });

		expect(screen.UNSAFE_queryAllByType(ExpoImage)).toHaveLength(0);
		expect(screen.getByText('View location')).toBeOnTheScreen();
	});
});
