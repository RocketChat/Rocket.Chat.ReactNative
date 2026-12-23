import { type ReactElement } from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import ForwardMessageView from '..';
import { mockedStore } from '~/reducers/mockedStore';
import { initStore } from '~/lib/store/auxStore';
import { getPermalinkMessage } from '~/lib/methods/getPermalinks';
import { localSearchSubscription } from '~/lib/methods/search';
import { postMessage } from '~/lib/services/restApi';
import { headerRightActions } from '~/lib/methods/helpers/navigation/headerActions';

const mockDispatch = jest.fn();
const mockNavigation = { setOptions: jest.fn(), dispatch: mockDispatch };
const mockRoute = { params: { message: { id: 'message-id' } } };
const mockShowActionSheet = jest.fn();

initStore(mockedStore);

jest.mock('@react-navigation/native', () => ({
	...jest.requireActual('@react-navigation/native'),
	useNavigation: () => mockNavigation,
	useRoute: () => mockRoute
}));

jest.mock('~/lib/methods/helpers/navigation/headerActions', () => ({
	headerRightActions: jest.fn(() => ({})),
	headerLeftCloseModal: jest.fn(() => ({}))
}));

jest.mock('~/containers/ActionSheet/Provider', () => ({
	useActionSheet: () => ({ showActionSheet: mockShowActionSheet, hideActionSheet: jest.fn() })
}));

jest.mock('~/containers/message/components/Preview', () => ({ __esModule: true, default: () => null }));
jest.mock('~/lib/methods/getPermalinks', () => ({ getPermalinkMessage: jest.fn() }));
jest.mock('~/lib/methods/search', () => ({ localSearchSubscription: jest.fn() }));
jest.mock('~/lib/services/restApi', () => ({ postMessage: jest.fn() }));

const alpha = { rid: 'alpha-id', name: 'alpha', t: 'p' };
const bravo = { rid: 'bravo-id', name: 'bravo', t: 'p' };
const forwardedText = '[ ](https://server/group/source?msg=message-id)\n';

const getSendAction = () => jest.mocked(headerRightActions).mock.lastCall![0][0];

const pressSend = async () => {
	expect(getSendAction().disabled).toBe(false);
	await act(async () => {
		await getSendAction().onPress!();
	});
};

const getSelectedRoomIds = () =>
	screen.queryAllByTestId(/^multi-select-chip-/).map(chip => chip.props.testID.replace('multi-select-chip-', ''));

const viewWithSheet = (sheet?: ReactElement) => (
	<Provider store={mockedStore}>
		<ForwardMessageView />
		{sheet}
	</Provider>
);

const renderView = async () => {
	render(viewWithSheet());
	await act(async () => {});
};

const selectRooms = (...names: string[]) => {
	fireEvent.press(screen.getByTestId('select-person-or-channel'));
	screen.rerender(viewWithSheet(mockShowActionSheet.mock.lastCall![0].children));
	names.forEach(name => fireEvent.press(screen.getByTestId(`multi-select-item-${name}`)));
	screen.rerender(viewWithSheet());
};

const failToPostTo = (failingRoomId: string) =>
	jest
		.mocked(postMessage)
		.mockImplementation(roomId =>
			roomId === failingRoomId ? Promise.reject(new Error('readonly')) : (Promise.resolve({}) as any)
		);

describe('ForwardMessageView', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		jest.spyOn(Alert, 'alert').mockImplementation(() => {});
		jest.mocked(localSearchSubscription).mockResolvedValue([alpha, bravo] as any);
		jest.mocked(getPermalinkMessage).mockResolvedValue('https://server/group/source?msg=message-id');
		jest.mocked(postMessage).mockResolvedValue({ success: true } as any);
	});

	it('closes the screen when every room gets the message', async () => {
		await renderView();
		selectRooms('alpha', 'bravo');
		await pressSend();

		expect(jest.mocked(postMessage).mock.calls).toEqual([
			['alpha-id', forwardedText],
			['bravo-id', forwardedText]
		]);
		expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'POP' }));
		expect(Alert.alert).not.toHaveBeenCalled();
	});

	it('names the failed room, keeps only it selected and retries only it', async () => {
		failToPostTo('bravo-id');
		await renderView();
		selectRooms('alpha', 'bravo');
		await pressSend();

		const [, alertMessage] = jest.mocked(Alert.alert).mock.lastCall!;
		expect(alertMessage).toContain('bravo');
		expect(alertMessage).not.toContain('alpha');
		expect(getSelectedRoomIds()).toEqual(['bravo-id']);
		expect(mockDispatch).not.toHaveBeenCalled();

		jest
			.mocked(postMessage)
			.mockClear()
			.mockResolvedValue({} as any);
		await pressSend();

		expect(jest.mocked(postMessage).mock.calls).toEqual([['bravo-id', forwardedText]]);
		expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'POP' }));
	});

	it('adds a room to the failed one without selecting the delivered room again', async () => {
		failToPostTo('bravo-id');
		jest.mocked(localSearchSubscription).mockResolvedValue([alpha, bravo, { rid: 'charlie-id', name: 'charlie', t: 'p' }] as any);
		await renderView();
		selectRooms('alpha', 'bravo');
		await pressSend();
		jest.mocked(postMessage).mockClear();
		selectRooms('charlie');
		await pressSend();

		expect(jest.mocked(postMessage).mock.calls.map(([roomId]) => roomId)).toEqual(['bravo-id', 'charlie-id']);
	});

	it('lets the user send again after the permalink fails', async () => {
		jest.mocked(getPermalinkMessage).mockRejectedValueOnce(new Error('no permalink'));
		await renderView();
		selectRooms('alpha');
		await pressSend();

		expect(postMessage).not.toHaveBeenCalled();
		expect(jest.mocked(Alert.alert).mock.lastCall?.[1]).toContain('alpha');
		await pressSend();
		expect(jest.mocked(postMessage).mock.calls).toEqual([['alpha-id', forwardedText]]);
	});

	it('locks the selection while the message is being sent', async () => {
		let finishPost = () => {};
		jest.mocked(postMessage).mockReturnValue(new Promise<any>(resolve => (finishPost = () => resolve({}))));
		await renderView();
		selectRooms('alpha', 'bravo');
		await act(async () => {
			getSendAction().onPress!();
		});

		fireEvent.press(screen.getByTestId('multi-select-chip-bravo-id'));
		expect(getSelectedRoomIds()).toEqual(['alpha-id', 'bravo-id']);

		await act(async () => finishPost());
		expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'POP' }));
	});
});
