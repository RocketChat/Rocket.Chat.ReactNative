import { render, screen } from '@testing-library/react-native';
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

describe('ContentLayout location validity', () => {
	it.each([
		['a NaN coordinate', { type: 'Point', coordinates: [NaN, 1] }],
		['an out-of-range latitude', { type: 'Point', coordinates: [0, 91] }],
		['missing coordinates', { type: 'Point' }],
		['an empty object', {}],
		['a string', 'somewhere']
	])('renders %s exactly like a message without a location', (_name, location) => {
		const expected = renderLayout({}).toJSON();
		screen.unmount();

		renderLayout({ location });

		expect(screen.toJSON()).toEqual(expected);
	});

	it('renders the card for a location message without attachments', () => {
		renderLayout({ location: { type: 'Point', coordinates: [10.5, 20.25] } });

		expect(screen.getByLabelText('Shared location')).toBeOnTheScreen();
	});
});
