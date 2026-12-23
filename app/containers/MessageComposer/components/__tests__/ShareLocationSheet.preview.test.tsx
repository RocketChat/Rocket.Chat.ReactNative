import { act, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { Image as ExpoImage } from 'expo-image';
import * as ExpoLocation from 'expo-location';

import { ShareLocationSheet } from '../ShareLocationSheet';
import { createMockedStore } from '~/reducers/mockedStore';
import { updateSettings } from '~/actions/settings';
import { selectServerSuccess } from '~/actions/server';
import log from '~/lib/methods/helpers/log';

jest.mock('expo-location', () => ({
	getCurrentPositionAsync: jest.fn(),
	Accuracy: { Balanced: 3, High: 4 }
}));
jest.mock('~/lib/methods/sendMessage', () => ({
	sendMessage: jest.fn(() => Promise.resolve())
}));
jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

const location = ExpoLocation as jest.Mocked<typeof ExpoLocation>;
const mockLog = log as jest.Mock;
const user = { id: 'abc', username: 'rocket.cat', name: 'Rocket Cat' };

const renderSheet = ({ key, server = 'https://open.rocket.chat' }: { key?: string; server?: string }) => {
	const store = createMockedStore();
	store.dispatch(selectServerSuccess({ server, version: '', name: '' }));
	if (key !== undefined) {
		store.dispatch(updateSettings('MapView_GMapsAPIKey', key));
	}
	return render(
		<Provider store={store}>
			<ShareLocationSheet rid='rid' user={user} onClose={jest.fn()} />
		</Provider>
	);
};

const flushPromises = () => act(async () => {});

describe('ShareLocationSheet preview', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		location.getCurrentPositionAsync.mockResolvedValue({ coords: { latitude: 20.25, longitude: 10.5 } } as any);
	});

	it('trims the key before putting it in the map request', async () => {
		renderSheet({ key: '  KEY  ' });
		await flushPromises();

		const { uri } = screen.UNSAFE_getByType(ExpoImage).props.source;
		expect(new URL(uri).searchParams.get('key')).toBe('KEY');
	});

	it.each([
		['never received', undefined],
		['empty', ''],
		['only whitespace', '   ']
	])('shows the pin fallback instead of a map when the key is %s', async (_name, key) => {
		renderSheet({ key });
		await flushPromises();

		expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
		expect(screen.getByText('Share')).toBeTruthy();
	});

	it('sends a Referer with a single trailing slash when the server URL already ends in one', async () => {
		renderSheet({ key: 'KEY', server: 'https://open.rocket.chat//' });
		await flushPromises();

		expect(screen.UNSAFE_getByType(ExpoImage).props.source.headers).toEqual({ Referer: 'https://open.rocket.chat/' });
	});

	it('does not log a timeout after the sheet closed while locating', async () => {
		jest.useFakeTimers();
		location.getCurrentPositionAsync.mockReturnValue(new Promise(() => undefined));
		const { unmount } = renderSheet({ key: 'KEY' });

		unmount();
		await act(async () => {
			jest.advanceTimersByTime(30_000);
		});

		expect(mockLog).not.toHaveBeenCalled();
		jest.useRealTimers();
	});
});
