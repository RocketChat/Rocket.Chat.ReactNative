import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import * as ExpoLocation from 'expo-location';

import { ShareLocationSheet } from '../ShareLocationSheet';
import { createMockedStore } from '~/reducers/mockedStore';
import { updateSettings } from '~/actions/settings';
import { selectServerSuccess } from '~/actions/server';
import { sendMessage } from '~/lib/methods/sendMessage';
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
const mockSendMessage = sendMessage as jest.Mock;
const mockLog = log as jest.Mock;
const user = { id: 'abc', username: 'rocket.cat', name: 'Rocket Cat' };

const renderSheet = (canShare?: () => Promise<boolean>) => {
	const store = createMockedStore();
	store.dispatch(selectServerSuccess({ server: 'https://open.rocket.chat', version: '', name: '' }));
	store.dispatch(updateSettings('MapView_GMapsAPIKey', 'KEY'));
	const onClose = jest.fn();
	render(
		<Provider store={store}>
			<ShareLocationSheet rid='rid' user={user} onClose={onClose} canShare={canShare} />
		</Provider>
	);
	return { onClose };
};

const flushPromises = () => act(async () => {});

describe('ShareLocationSheet send', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		location.getCurrentPositionAsync.mockResolvedValue({ coords: { latitude: 20.25, longitude: 10.5 } } as any);
	});

	it('closes as soon as the message is handed off, without waiting for the server', async () => {
		mockSendMessage.mockImplementation(() => new Promise(() => undefined));
		const { onClose } = renderSheet();
		await flushPromises();

		fireEvent.press(screen.getByText('Share'));
		await flushPromises();

		expect(mockSendMessage).toHaveBeenCalledTimes(1);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('logs a failed send after the sheet closed', async () => {
		const error = new Error('send failed');
		mockSendMessage.mockImplementation(() => Promise.reject(error));
		const { onClose } = renderSheet();
		await flushPromises();

		fireEvent.press(screen.getByText('Share'));
		await flushPromises();

		expect(onClose).toHaveBeenCalledTimes(1);
		expect(mockLog).toHaveBeenCalledWith(error);
		expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(mockLog.mock.invocationCallOrder[0]);
	});

	it('sends when the room can still share', async () => {
		const { onClose } = renderSheet(() => Promise.resolve(true));
		await flushPromises();

		fireEvent.press(screen.getByText('Share'));
		await flushPromises();

		expect(mockSendMessage).toHaveBeenCalledTimes(1);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('sends nothing and closes when the room became encrypted while the sheet was open', async () => {
		const { onClose } = renderSheet(() => Promise.resolve(false));
		await flushPromises();

		fireEvent.press(screen.getByText('Share'));
		await flushPromises();

		expect(mockSendMessage).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('sends nothing and closes when the room check fails', async () => {
		const error = new Error('db');
		const { onClose } = renderSheet(() => Promise.reject(error));
		await flushPromises();

		fireEvent.press(screen.getByText('Share'));
		await flushPromises();

		expect(mockSendMessage).not.toHaveBeenCalled();
		expect(mockLog).toHaveBeenCalledWith(error);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	describe('the room check outlives the sheet', () => {
		const deferredCheck = () => {
			let resolve: (value: boolean) => void = () => undefined;
			const promise = new Promise<boolean>(res => {
				resolve = res;
			});
			return { promise, resolve };
		};

		it.each([true, false])('Cancel during the check sends nothing and closes once (check resolves %p)', async result => {
			const check = deferredCheck();
			const { onClose } = renderSheet(() => check.promise);
			await flushPromises();

			fireEvent.press(screen.getByText('Share'));
			fireEvent.press(screen.getByText('Cancel'));
			await act(async () => {
				check.resolve(result);
			});

			expect(mockSendMessage).not.toHaveBeenCalled();
			expect(onClose).toHaveBeenCalledTimes(1);
		});

		it('sends nothing when the sheet unmounted during the check', async () => {
			const check = deferredCheck();
			const { onClose } = renderSheet(() => check.promise);
			await flushPromises();

			fireEvent.press(screen.getByText('Share'));
			screen.unmount();
			await act(async () => {
				check.resolve(true);
			});

			expect(mockSendMessage).not.toHaveBeenCalled();
			expect(onClose).not.toHaveBeenCalled();
		});
	});
});
