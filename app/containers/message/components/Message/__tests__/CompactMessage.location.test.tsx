import { render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { createMockedStore } from '~/reducers/mockedStore';
import { updateSettings } from '~/actions/settings';
import { selectServerSuccess } from '~/actions/server';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import Message from '../Message';

const store = createMockedStore();
store.dispatch(selectServerSuccess({ server: 'https://open.rocket.chat', version: '', name: '' }));
store.dispatch(updateSettings('MapView_GMapsAPIKey', ''));

const threadReply = {
	id: 'reply-id',
	msg: '',
	tmid: 'thread-id',
	tmsg: 'thread start',
	ts: new Date(),
	u: { _id: 'author-id', username: 'rocket.cat' },
	location: { type: 'Point', coordinates: [10.5, 20.25] }
} as unknown as TAnyMessageModel;

const previousItem = {
	id: 'previous-id',
	msg: 'before',
	ts: new Date(),
	u: { _id: 'author-id', username: 'rocket.cat' }
} as unknown as TAnyMessageModel;

const renderMessage = ({ isIgnored = false } = {}) =>
	render(
		<Provider store={store}>
			<MessageRoomProvider>
				<MessageProvider item={threadReply} previousItem={previousItem} isIgnored={isIgnored}>
					<Message />
				</MessageProvider>
			</MessageRoomProvider>
		</Provider>
	);

describe('Location in the compact layout', () => {
	it('shows the location card on a thread reply shown in the main room', () => {
		renderMessage();

		expect(screen.getByText('View location')).toBeOnTheScreen();
	});

	it('hides the location card of an ignored message', () => {
		renderMessage({ isIgnored: true });

		expect(screen.queryByText('View location')).toBeNull();
	});
});
