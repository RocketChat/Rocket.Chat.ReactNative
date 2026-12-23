import { useEffect, type ReactElement, type RefObject } from 'react';
import { act, render, renderHook, screen, fireEvent, waitFor, userEvent } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { makeMutable } from 'react-native-reanimated';
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync, useAudioRecorder, PermissionStatus } from 'expo-audio';

import { MessageComposerContainer } from './MessageComposerContainer';
import { ComposerAttachments } from './components/Attachments/ComposerAttachments';
import { setPermissions } from '~/actions/permissions';
import { addSettings } from '~/actions/settings';
import { selectServerRequest } from '~/actions/server';
import { setUser } from '~/actions/login';
import { mockedStore } from '~/reducers/mockedStore';
import { type IPermissionsState } from '~/reducers/permissions';
import { type IMessage, type TMessageActionState } from '~/definitions/IMessage';
import { type IShareAttachment } from '~/definitions/IAttachment';
import { colors } from '~/lib/constants/colors';
import { type ComposerState } from './ComposerStore';
import { ComposerProvider } from './ComposerStore';
import { createMessageActionStore, MessageActionProvider, type TMessageActionStore } from '../message/stores/MessageActionStore';
import * as EmojiKeyboardHook from './hooks/useEmojiKeyboard';
import { initStore } from '~/lib/store/auxStore';
import { searchRemote } from '~/lib/methods/search';
import database from '~/lib/database';
import { useMessageComposerApi } from './context';
import { type IMessageComposerRef } from './interfaces';
import { sendFileMessage } from '~/lib/methods/sendFileMessage';
import { UploadNotSavedError } from '~/lib/methods/sendFileMessage/utils';
import { runSlashCommand } from '~/lib/services/restApi';
import log from '~/lib/methods/helpers/log';
import { RECORDING_SETTINGS } from '~/lib/constants/audio';
import { useBackHandler } from '@react-native-community/hooks';

jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));

jest.mock('@react-native-community/hooks', () => ({
	...jest.requireActual('@react-native-community/hooks'),
	useBackHandler: jest.fn()
}));

jest.useFakeTimers();

// Ensure search returns at least one item so autocomplete renders
jest.mock('~/lib/methods/search', () => ({
	searchLocal: jest.fn(() => []),
	searchRemote: jest.fn(() => [{ _id: 'u1', username: 'john', name: 'John' }])
}));

jest.mock('~/lib/services/restApi', () => ({
	getListCannedResponse: jest.fn(() => ({
		success: true,
		cannedResponses: [{ _id: '1', shortcut: 'brb', text: 'Be right back' }]
	})),
	runSlashCommand: jest.fn(() => Promise.resolve())
}));

jest.mock('~/lib/methods/sendFileMessage', () => ({
	sendFileMessage: jest.fn(() => Promise.resolve())
}));

const user = userEvent.setup();

const advanceComposerTimers = async (time = 500) => {
	await act(() => {
		jest.advanceTimersByTime(time);
	});
};

const renderAndFlush = async (ui: ReactElement) => {
	render(ui);
	await act(async () => {
		await Promise.resolve();
	});
};

const initialStoreState = () => {
	const baseUrl = 'https://open.rocket.chat';
	mockedStore.dispatch(selectServerRequest(baseUrl, '6.4.0'));
	mockedStore.dispatch(
		setUser({
			id: 'abc',
			username: 'rocket.cat',
			name: 'Rocket Cat',
			roles: ['user'],
			settings: {
				preferences: {
					convertAsciiEmoji: true
				}
			}
		})
	);

	const permissions: IPermissionsState = { 'mobile-upload-file': ['user'] };
	mockedStore.dispatch(setPermissions(permissions));
	mockedStore.dispatch(addSettings({ Message_AudioRecorderEnabled: true }));
	initStore(mockedStore);
};
initialStoreState();

jest.mock('~/lib/database/services/Message', () => {
	const getMessage = (messageId: any) => ({
		id: messageId,
		rid: 'rid',
		msg: messageId !== 'image' ? `Message ${messageId}` : undefined,
		attachments:
			messageId === 'image'
				? [
						{
							description: `Attachment description for ${messageId}`
						}
					]
				: []
	});
	return { getMessageById: getMessage, getMessageOrThreadMessageById: getMessage };
});

const initialContext = {
	rid: 'rid',
	t: 'd',
	tmid: undefined,
	roomTitle: 'Rocket Chat',
	sharing: false,
	editCancel: jest.fn(),
	editRequest: jest.fn(),
	onSendMessage: jest.fn(),
	onRemoveQuoteMessage: jest.fn()
};

const Render = ({
	context,
	action,
	actionStore,
	children,
	forwardedRef
}: {
	context?: Partial<ComposerState>;
	action?: TMessageActionState;
	actionStore?: TMessageActionStore;
	children?: ReactElement;
	forwardedRef?: RefObject<IMessageComposerRef | null>;
}) => (
	<Provider store={mockedStore}>
		<MessageActionProvider store={actionStore} initialAction={action}>
			<ComposerProvider {...initialContext} {...context}>
				<MessageComposerContainer ref={forwardedRef}>
					<>
						<ComposerAttachments />
						{children}
					</>
				</MessageComposerContainer>
			</ComposerProvider>
		</MessageActionProvider>
	</Provider>
);

const AttachmentSeeder = ({ attachments }: { attachments: IShareAttachment[] }) => {
	const { addAttachments } = useMessageComposerApi();

	useEffect(() => {
		addAttachments(attachments);
	}, [addAttachments, attachments]);

	return null;
};

const sharedValue = {
	value: false,
	get: () => sharedValue.value,
	set: (v: boolean) => {
		sharedValue.value = v;
	},
	addListener: jest.fn(),
	removeListener: jest.fn(),
	modify: jest.fn()
};

const sharedValueSearchbar = {
	value: false,
	get: () => sharedValueSearchbar.value,
	set: (v: boolean) => {
		sharedValueSearchbar.value = v;
	},
	addListener: jest.fn(),
	removeListener: jest.fn(),
	modify: jest.fn()
};

const keyboardHeightSharedValue = {
	value: 0,
	get: () => keyboardHeightSharedValue.value,
	set: (v: number) => {
		keyboardHeightSharedValue.value = v;
	},
	addListener: jest.fn(),
	removeListener: jest.fn(),
	modify: jest.fn()
};

const mockEmojiKeyboard = (overrides: Partial<ReturnType<typeof EmojiKeyboardHook.useEmojiKeyboard>> = {}) =>
	jest.spyOn(EmojiKeyboardHook, 'useEmojiKeyboard').mockReturnValue({
		showEmojiPickerSharedValue: sharedValue,
		showEmojiKeyboard: false,
		openEmojiKeyboard: jest.fn(),
		closeEmojiKeyboard: jest.fn(),
		showEmojiSearchbarSharedValue: sharedValueSearchbar,
		showEmojiSearchbar: false,
		openEmojiSearchbar: jest.fn(),
		backToEmojiPicker: jest.fn(),
		resetKeyboard: jest.fn(),
		keyboardHeight: keyboardHeightSharedValue,
		keyboardProgress: makeMutable(0),
		toolbarHeight: makeMutable(0),
		...overrides
	});

beforeEach(() => {
	(runSlashCommand as jest.Mock).mockClear();
	// Default DB mocks used by autocomplete
	(database.active.get as unknown as jest.Mock).mockImplementation(() => ({
		query: jest.fn(() => ({ fetch: jest.fn(() => Promise.resolve([])) }))
	}));
	mockEmojiKeyboard();
	sharedValue.value = false; // reset before each test
	sharedValueSearchbar.value = false;
	keyboardHeightSharedValue.value = 0;
});

describe('MessageComposer', () => {
	describe('Android back button', () => {
		const pressBack = () => jest.mocked(useBackHandler).mock.lastCall?.[0]();
		let isFocusedSpy: jest.SpyInstance | undefined;
		const mockIsFocused = (isFocused: boolean) => {
			isFocusedSpy = jest.spyOn(jest.requireMock('@react-navigation/native'), 'useIsFocused').mockReturnValue(isFocused);
		};

		afterEach(() => {
			isFocusedSpy?.mockRestore();
			isFocusedSpy = undefined;
		});

		const renderWithEmojiKeyboard = (state: { showEmojiKeyboard: boolean; showEmojiSearchbar: boolean }) => {
			const resetKeyboard = jest.fn();
			mockEmojiKeyboard({ resetKeyboard, ...state });
			render(<Render />);
			return { resetKeyboard };
		};

		test('closes the emoji picker instead of leaving the room', () => {
			const { resetKeyboard } = renderWithEmojiKeyboard({ showEmojiKeyboard: true, showEmojiSearchbar: false });

			expect(pressBack()).toBe(true);
			expect(resetKeyboard).toHaveBeenCalledTimes(1);
		});

		test('closes the emoji search', () => {
			const { resetKeyboard } = renderWithEmojiKeyboard({ showEmojiKeyboard: false, showEmojiSearchbar: true });

			expect(pressBack()).toBe(true);
			expect(resetKeyboard).toHaveBeenCalledTimes(1);
		});

		test('leaves back to the screen on top when the room is not focused', () => {
			mockIsFocused(false);
			const { resetKeyboard } = renderWithEmojiKeyboard({ showEmojiKeyboard: true, showEmojiSearchbar: false });

			expect(pressBack()).toBe(false);
			expect(resetKeyboard).not.toHaveBeenCalled();
		});

		test('leaves the room when no emoji keyboard is open', () => {
			const { resetKeyboard } = renderWithEmojiKeyboard({ showEmojiKeyboard: false, showEmojiSearchbar: false });

			expect(pressBack()).toBe(false);
			expect(resetKeyboard).not.toHaveBeenCalled();
		});
	});

	describe('Toolbar', () => {
		test('requests the emoji picker when the emoji button is pressed', async () => {
			const openEmojiKeyboard = jest.fn();
			mockEmojiKeyboard({ openEmojiKeyboard });
			render(<Render />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await user.press(screen.getByTestId('message-composer-open-emoji'));

			expect(openEmojiKeyboard).toHaveBeenCalledTimes(1);
		});

		test('shows Search and Backspace when the emoji keyboard is open', () => {
			mockEmojiKeyboard({ showEmojiKeyboard: true });
			render(<Render />);

			expect(screen.getByTestId('emoji-picker-search')).toBeOnTheScreen();
			expect(screen.getByTestId('emoji-picker-backspace')).toBeOnTheScreen();
		});

		describe('Markdown', () => {
			test('tap markdown', async () => {
				render(<Render />);

				await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
				await waitFor(() => screen.getByTestId('message-composer-open-markdown'));
				await user.press(screen.getByTestId('message-composer-open-markdown'));
				await waitFor(() => screen.getByTestId('message-composer-close-markdown'));
				expect(screen.getByTestId('message-composer-close-markdown')).toBeOnTheScreen();
				expect(screen.getByTestId('message-composer-bold')).toBeOnTheScreen();
				expect(screen.getByTestId('message-composer-italic')).toBeOnTheScreen();
				expect(screen.getByTestId('message-composer-strike')).toBeOnTheScreen();
				expect(screen.getByTestId('message-composer-code')).toBeOnTheScreen();
				expect(screen.getByTestId('message-composer-code-block')).toBeOnTheScreen();
			});

			test('sends the bold markers and restores the microphone after sending', async () => {
				const onSendMessage = jest.fn();
				render(<Render context={{ onSendMessage }} />);

				await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
				await waitFor(() => screen.getByTestId('message-composer-open-markdown'));
				await user.press(screen.getByTestId('message-composer-open-markdown'));
				await waitFor(() => screen.getByTestId('message-composer-bold'));
				await user.press(screen.getByTestId('message-composer-bold'));
				await user.press(screen.getByTestId('message-composer-send'));
				expect(onSendMessage).toHaveBeenCalledTimes(1);
				expect(onSendMessage).toHaveBeenCalledWith('**', false);
				expect(screen.getByTestId('message-composer-send-audio')).toBeOnTheScreen();
			});

			test('type test and tap bold', async () => {
				const onSendMessage = jest.fn();
				render(<Render context={{ onSendMessage }} />);

				await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'test');
				await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
				await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
					nativeEvent: { selection: { start: 0, end: 4 } }
				});
				await waitFor(() => screen.getByTestId('message-composer-open-markdown'));
				await user.press(screen.getByTestId('message-composer-open-markdown'));
				await waitFor(() => screen.getByTestId('message-composer-bold'));
				await user.press(screen.getByTestId('message-composer-bold'));
				await user.press(screen.getByTestId('message-composer-send'));
				expect(onSendMessage).toHaveBeenCalledTimes(1);
				expect(onSendMessage).toHaveBeenCalledWith('*test*', false);
			});

			test('tap italic', async () => {
				const onSendMessage = jest.fn();
				render(<Render context={{ onSendMessage }} />);

				await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
				await waitFor(() => screen.getByTestId('message-composer-open-markdown'));
				await user.press(screen.getByTestId('message-composer-open-markdown'));
				await waitFor(() => screen.getByTestId('message-composer-italic'));
				await user.press(screen.getByTestId('message-composer-italic'));
				await user.press(screen.getByTestId('message-composer-send'));
				expect(onSendMessage).toHaveBeenCalledTimes(1);
				expect(onSendMessage).toHaveBeenCalledWith('__', false);
			});

			test('type test and tap italic', async () => {
				const onSendMessage = jest.fn();
				render(<Render context={{ onSendMessage }} />);

				await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'test');
				await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
				await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
					nativeEvent: { selection: { start: 0, end: 4 } }
				});
				await waitFor(() => screen.getByTestId('message-composer-open-markdown'));
				await user.press(screen.getByTestId('message-composer-open-markdown'));
				await waitFor(() => screen.getByTestId('message-composer-italic'));
				await user.press(screen.getByTestId('message-composer-italic'));
				await user.press(screen.getByTestId('message-composer-send'));
				expect(onSendMessage).toHaveBeenCalledTimes(1);
				expect(onSendMessage).toHaveBeenCalledWith('_test_', false);
			});

			test('tap strike', async () => {
				const onSendMessage = jest.fn();
				render(<Render context={{ onSendMessage }} />);

				await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
				await waitFor(() => screen.getByTestId('message-composer-open-markdown'));
				await user.press(screen.getByTestId('message-composer-open-markdown'));
				await waitFor(() => screen.getByTestId('message-composer-strike'));
				await user.press(screen.getByTestId('message-composer-strike'));
				await user.press(screen.getByTestId('message-composer-send'));
				expect(onSendMessage).toHaveBeenCalledTimes(1);
				expect(onSendMessage).toHaveBeenCalledWith('~~', false);
			});

			test('type test and tap strike', async () => {
				const onSendMessage = jest.fn();
				render(<Render context={{ onSendMessage }} />);

				await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'test');
				await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
				await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
					nativeEvent: { selection: { start: 0, end: 4 } }
				});
				await waitFor(() => screen.getByTestId('message-composer-open-markdown'));
				await user.press(screen.getByTestId('message-composer-open-markdown'));
				await waitFor(() => screen.getByTestId('message-composer-strike'));
				await user.press(screen.getByTestId('message-composer-strike'));
				await user.press(screen.getByTestId('message-composer-send'));
				expect(onSendMessage).toHaveBeenCalledTimes(1);
				expect(onSendMessage).toHaveBeenCalledWith('~test~', false);
			});

			test('tap code', async () => {
				const onSendMessage = jest.fn();
				render(<Render context={{ onSendMessage }} />);

				await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
				await waitFor(() => screen.getByTestId('message-composer-open-markdown'));
				await user.press(screen.getByTestId('message-composer-open-markdown'));
				await waitFor(() => screen.getByTestId('message-composer-code'));
				await user.press(screen.getByTestId('message-composer-code'));
				await user.press(screen.getByTestId('message-composer-send'));
				expect(onSendMessage).toHaveBeenCalledTimes(1);
				expect(onSendMessage).toHaveBeenCalledWith('``', false);
			});

			test('type test and tap code', async () => {
				const onSendMessage = jest.fn();
				render(<Render context={{ onSendMessage }} />);

				await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'test');
				await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
				await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
					nativeEvent: { selection: { start: 0, end: 4 } }
				});
				await waitFor(() => screen.getByTestId('message-composer-open-markdown'));
				await user.press(screen.getByTestId('message-composer-open-markdown'));
				await waitFor(() => screen.getByTestId('message-composer-code'));
				await user.press(screen.getByTestId('message-composer-code'));
				await user.press(screen.getByTestId('message-composer-send'));
				expect(onSendMessage).toHaveBeenCalledTimes(1);
				expect(onSendMessage).toHaveBeenCalledWith('`test`', false);
			});

			test('tap code-block', async () => {
				const onSendMessage = jest.fn();
				render(<Render context={{ onSendMessage }} />);

				await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
				await waitFor(() => screen.getByTestId('message-composer-open-markdown'));
				await user.press(screen.getByTestId('message-composer-open-markdown'));
				await waitFor(() => screen.getByTestId('message-composer-code-block'));
				await user.press(screen.getByTestId('message-composer-code-block'));
				await user.press(screen.getByTestId('message-composer-send'));
				expect(onSendMessage).toHaveBeenCalledTimes(1);
				expect(onSendMessage).toHaveBeenCalledWith('``````', false);
			});

			test('type test and tap code-block', async () => {
				const onSendMessage = jest.fn();
				render(<Render context={{ onSendMessage }} />);

				await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'test');
				await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
				await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
					nativeEvent: { selection: { start: 0, end: 4 } }
				});
				await waitFor(() => screen.getByTestId('message-composer-open-markdown'));
				await user.press(screen.getByTestId('message-composer-open-markdown'));
				await waitFor(() => screen.getByTestId('message-composer-code-block'));
				await user.press(screen.getByTestId('message-composer-code-block'));
				await user.press(screen.getByTestId('message-composer-send'));
				expect(onSendMessage).toHaveBeenCalledTimes(1);
				expect(onSendMessage).toHaveBeenCalledWith('```test```', false);
			});
		});

		test('tap mention', async () => {
			const onSendMessage = jest.fn();
			render(<Render context={{ onSendMessage }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await waitFor(() => screen.getByTestId('message-composer-mention'));
			await user.press(screen.getByTestId('message-composer-mention'));
			await user.press(screen.getByTestId('message-composer-send'));
			expect(onSendMessage).toHaveBeenCalledTimes(1);
			expect(onSendMessage).toHaveBeenCalledWith('@', false);
		});

		test('tap mention after a trailing space starts a separate word with keyboard corrections off', async () => {
			const onSendMessage = jest.fn();
			render(<Render context={{ onSendMessage }} />);
			const input = screen.getByTestId('message-composer-input');

			await fireEvent(input, 'focus');
			await fireEvent.changeText(input, 'hi ');
			await fireEvent(input, 'selectionChange', { nativeEvent: { selection: { start: 3, end: 3 } } });
			await user.press(screen.getByTestId('message-composer-mention'));
			expect(input.props.autoCorrect).toBe(false);

			await user.press(screen.getByTestId('message-composer-send'));
			expect(onSendMessage).toHaveBeenCalledWith('hi @', false);
		});
	});

	describe('Autocomplete', () => {
		test('typing @ opens autocomplete', async () => {
			render(<Render />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), '@');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 1, end: 1 } }
			});

			await advanceComposerTimers();

			await waitFor(() => expect(screen.getByTestId('autocomplete')).toBeOnTheScreen());
		});

		test('select @ user inserts mention and sends, autocomplete hides', async () => {
			const onSendMessage = jest.fn();
			(searchRemote as unknown as jest.Mock).mockImplementationOnce(() => [{ _id: 'u1', username: 'john', name: 'John' }]);
			render(<Render context={{ onSendMessage }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), '@');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 1, end: 1 } }
			});
			await advanceComposerTimers();
			await waitFor(() => expect(screen.getByTestId('autocomplete-item-John')).toBeOnTheScreen());

			await user.press(screen.getByTestId('autocomplete-item-John'));
			await waitFor(() => expect(screen.queryByTestId('autocomplete')).not.toBeOnTheScreen());

			await user.press(screen.getByTestId('message-composer-send'));
			expect(onSendMessage).toHaveBeenCalledTimes(1);
			expect(onSendMessage).toHaveBeenCalledWith('@john', false);
		});

		test('does not show @all or @here in autocomplete when user does not have permissions', async () => {
			mockedStore.dispatch(setPermissions({ 'mention-all': [], 'mention-here': [] }));
			const onSendMessage = jest.fn();
			render(<Render context={{ onSendMessage }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), '@');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 1, end: 1 } }
			});
			await advanceComposerTimers();

			await waitFor(() => expect(screen.queryByTestId('autocomplete-item-all')).not.toBeOnTheScreen());
			await waitFor(() => expect(screen.queryByTestId('autocomplete-item-here')).not.toBeOnTheScreen());
		});

		test('shows only @all when user has mention-all permission', async () => {
			mockedStore.dispatch(setPermissions({ 'mention-all': ['user'], 'mention-here': [] }));
			const onSendMessage = jest.fn();
			render(<Render context={{ onSendMessage }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), '@');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 1, end: 1 } }
			});
			await advanceComposerTimers();

			await waitFor(() => expect(screen.queryByTestId('autocomplete-item-all')).toBeOnTheScreen());
			await waitFor(() => expect(screen.queryByTestId('autocomplete-item-here')).not.toBeOnTheScreen());
		});

		test('shows only @here when user has mention-here permission', async () => {
			mockedStore.dispatch(setPermissions({ 'mention-here': ['user'], 'mention-all': [] }));
			const onSendMessage = jest.fn();
			render(<Render context={{ onSendMessage }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), '@');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 1, end: 1 } }
			});
			await advanceComposerTimers();

			await waitFor(() => expect(screen.queryByTestId('autocomplete-item-here')).toBeOnTheScreen());
			await waitFor(() => expect(screen.queryByTestId('autocomplete-item-all')).not.toBeOnTheScreen());
		});

		test('shows both @all and @here when user has both permissions', async () => {
			mockedStore.dispatch(setPermissions({ 'mention-all': ['user'], 'mention-here': ['user'] }));
			const onSendMessage = jest.fn();
			render(<Render context={{ onSendMessage }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), '@');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 1, end: 1 } }
			});
			await advanceComposerTimers();

			await waitFor(() => expect(screen.queryByTestId('autocomplete-item-all')).toBeOnTheScreen());
			await waitFor(() => expect(screen.queryByTestId('autocomplete-item-here')).toBeOnTheScreen());
		});

		test('select # room inserts channel and sends, autocomplete hides', async () => {
			const onSendMessage = jest.fn();
			(searchRemote as unknown as jest.Mock).mockImplementationOnce(() => [{ rid: 'r1', name: 'general', t: 'c' }]);
			render(<Render context={{ onSendMessage }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), '#');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 1, end: 1 } }
			});
			await advanceComposerTimers();
			await waitFor(() => expect(screen.getByTestId('autocomplete-item-general')).toBeOnTheScreen());

			await user.press(screen.getByTestId('autocomplete-item-general'));
			await waitFor(() => expect(screen.queryByTestId('autocomplete')).not.toBeOnTheScreen());

			await user.press(screen.getByTestId('message-composer-send'));
			expect(onSendMessage).toHaveBeenCalledTimes(1);
			expect(onSendMessage).toHaveBeenCalledWith('#general', false);
		});

		test('typing # after a slash command opens channel autocomplete', async () => {
			const onSendMessage = jest.fn();
			(searchRemote as unknown as jest.Mock).mockImplementationOnce(() => [{ rid: 'r1', name: 'general', t: 'c' }]);
			render(<Render context={{ onSendMessage }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), '/hello #');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 8, end: 8 } }
			});
			await advanceComposerTimers();

			await waitFor(() => expect(screen.getByTestId('autocomplete-item-general')).toBeOnTheScreen());
		});

		test('typing @ after a slash command opens user autocomplete', async () => {
			const onSendMessage = jest.fn();
			render(<Render context={{ onSendMessage }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), '/hello @');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 8, end: 8 } }
			});
			await advanceComposerTimers();

			await waitFor(() => expect(screen.getByTestId('autocomplete-item-John')).toBeOnTheScreen());
		});

		test('select : emoji inserts emoji and sends, autocomplete hides', async () => {
			const onSendMessage = jest.fn();
			render(<Render context={{ onSendMessage }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), ':smi');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 4, end: 4 } }
			});
			await advanceComposerTimers();
			await waitFor(() => expect(screen.getByTestId('autocomplete-item-smile')).toBeOnTheScreen());

			await user.press(screen.getByTestId('autocomplete-item-smile'));
			await waitFor(() => expect(screen.queryByTestId('autocomplete')).not.toBeOnTheScreen());

			await user.press(screen.getByTestId('message-composer-send'));
			expect(onSendMessage).toHaveBeenCalledTimes(1);
			expect(onSendMessage).toHaveBeenCalledWith(':smile:', false);
		});

		test('select / command inserts command text and sends, autocomplete hides', async () => {
			const onSendMessage = jest.fn();
			const getSpy = jest.spyOn(database.active as any, 'get');
			(getSpy as any).mockImplementation((table: string) => {
				if (table === 'slash_commands') {
					return {
						query: jest.fn(() => ({
							fetch: jest.fn(() => Promise.resolve([{ id: 'hello', description: 'desc', appId: 'app-id' }]))
						}))
					};
				}
				return { query: jest.fn(() => ({ fetch: jest.fn(() => Promise.resolve([])) })) };
			});
			render(<Render context={{ onSendMessage }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), '/hello');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 6, end: 6 } }
			});
			await advanceComposerTimers();
			await screen.findByTestId('autocomplete');
			await user.press(screen.getByTestId('message-composer-send'));
			await waitFor(() => expect(screen.queryByTestId('autocomplete')).not.toBeOnTheScreen());
			expect(runSlashCommand).toHaveBeenCalledWith('hello', 'rid', '', expect.any(String), undefined);
			expect(onSendMessage).not.toHaveBeenCalled();
		});

		test('select ! canned response inserts text and sends, autocomplete hides', async () => {
			const onSendMessage = jest.fn();
			render(<Render context={{ onSendMessage, t: 'l' }} />);

			await fireEvent(screen.getByTestId('message-composer-input'), 'focus');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), '!');
			await fireEvent(screen.getByTestId('message-composer-input'), 'selectionChange', {
				nativeEvent: { selection: { start: 1, end: 1 } }
			});
			await advanceComposerTimers();
			await waitFor(() => expect(screen.getByTestId('autocomplete-item-brb')).toBeOnTheScreen());

			await user.press(screen.getByTestId('autocomplete-item-brb'));
			await waitFor(() => expect(screen.queryByTestId('autocomplete')).not.toBeOnTheScreen());

			await user.press(screen.getByTestId('message-composer-send'));
			expect(onSendMessage).toHaveBeenCalledTimes(1);
			expect(onSendMessage).toHaveBeenCalledWith('Be right back', false);
		});
	});

	describe('edit message', () => {
		const onSendMessage = jest.fn();
		const editCancel = jest.fn();
		const editRequest = jest.fn();
		const id = 'messageId';
		beforeEach(() => {
			return renderAndFlush(
				<Render context={{ rid: 'rid', onSendMessage, editCancel, editRequest }} action={{ kind: 'edit', messageId: id }} />
			);
		});
		test('init', async () => {
			await screen.findByTestId('message-composer');
			expect(screen.getByTestId('message-composer')).toHaveStyle({ backgroundColor: colors.light.statusBackgroundWarning2 });
			expect(screen.getByTestId('message-composer-actions')).toBeOnTheScreen();
			expect(screen.queryByTestId('message-composer-send-audio')).not.toBeOnTheScreen();
			expect(screen.getByTestId('message-composer-cancel-edit')).toBeOnTheScreen();
		});
		test('cancel', async () => {
			await screen.findByTestId('message-composer');
			expect(screen.getByTestId('message-composer')).toHaveStyle({ backgroundColor: colors.light.statusBackgroundWarning2 });
			await user.press(screen.getByTestId('message-composer-cancel-edit'));
			expect(editCancel).toHaveBeenCalledTimes(1);
			expect(screen.getByTestId('message-composer-actions')).toBeOnTheScreen();
			expect(screen.queryByTestId('message-composer-send-audio')).not.toBeOnTheScreen();
			expect(screen.getByTestId('message-composer-cancel-edit')).toBeOnTheScreen();
		});
		test('send', async () => {
			await screen.findByTestId('message-composer');
			expect(screen.getByTestId('message-composer')).toHaveStyle({ backgroundColor: colors.light.statusBackgroundWarning2 });
			await user.press(screen.getByTestId('message-composer-send'));
			expect(editRequest).toHaveBeenCalledTimes(1);
			expect(editRequest).toHaveBeenCalledWith({ id, msg: `Message ${id}`, rid: 'rid' });
		});
	});

	describe('edit image description', () => {
		const editRequest = jest.fn();
		const id = 'image';
		test('edit image', async () => {
			await renderAndFlush(<Render context={{ rid: 'rid', editRequest }} action={{ kind: 'edit', messageId: id }} />);
			await screen.findByTestId('message-composer');
			await user.press(screen.getByTestId('message-composer-send'));
			expect(editRequest).toHaveBeenCalledWith({ id, msg: `Attachment description for ${id}`, rid: 'rid' });
		});
	});

	const messageIds = ['abc', 'def'];
	jest.mock('./hooks/useMessage', () => ({
		useMessage: (messageId: string) => {
			if (!messageIds.includes(messageId)) {
				return null;
			}
			const message = {
				id: messageId,
				msg: 'quote this',
				u: {
					username: 'rocket.cat'
				}
			} as IMessage;
			return message;
		}
	}));

	jest.mock('~/lib/store/auxStore', () => ({
		store: {
			getState: () => mockedStore.getState()
		}
	}));

	describe('Quote', () => {
		test('Add quote `abc`', async () => {
			render(<Render action={{ kind: 'quote', messageIds: ['abc'] }} />);
			await screen.findByTestId('composer-quote-abc');
			expect(screen.queryByTestId('composer-quote-abc')).toBeOnTheScreen();
		});

		test('Add quote `def`', async () => {
			render(<Render action={{ kind: 'quote', messageIds: ['abc', 'def'] }} />);
			await screen.findByTestId('composer-quote-abc');
			expect(screen.queryByTestId('composer-quote-abc')).toBeOnTheScreen();
			expect(screen.queryByTestId('composer-quote-def')).toBeOnTheScreen();
		});

		test('Remove a quote', async () => {
			const onRemoveQuoteMessage = jest.fn();
			render(<Render context={{ onRemoveQuoteMessage }} action={{ kind: 'quote', messageIds: ['abc', 'def'] }} />);
			await screen.findByTestId('composer-quote-def');
			await user.press(screen.getByTestId('composer-quote-remove-def'));
			expect(onRemoveQuoteMessage).toHaveBeenCalledTimes(1);
			expect(onRemoveQuoteMessage).toHaveBeenCalledWith('def');
		});

		test('Send a quoted message in a main room passes false for tshow', async () => {
			const onSendMessage = jest.fn();
			render(<Render context={{ onSendMessage }} action={{ kind: 'quote', messageIds: ['abc'] }} />);
			await screen.findByTestId('composer-quote-abc');
			await user.type(screen.getByTestId('message-composer-input'), 'reply');
			await user.press(screen.getByTestId('message-composer-send'));
			expect(onSendMessage).toHaveBeenCalledTimes(1);
			expect(onSendMessage).toHaveBeenCalledWith(expect.stringContaining('reply'), false);
		});

		test('Send a quoted message in a thread with "Also send to channel" unchecked passes false', async () => {
			const onSendMessage = jest.fn();
			render(<Render context={{ tmid: 'tmid', onSendMessage }} action={{ kind: 'quote', messageIds: ['abc'] }} />);
			await screen.findByTestId('composer-quote-abc');
			await screen.findByTestId('send-to-channel-unchecked');
			await user.type(screen.getByTestId('message-composer-input-thread'), 'thread reply');
			await user.press(screen.getByTestId('message-composer-send'));
			expect(onSendMessage).toHaveBeenCalledTimes(1);
			expect(onSendMessage).toHaveBeenCalledWith(expect.stringContaining('thread reply'), false);
		});

		test('Send a quoted message in a thread with "Also send to channel" checked passes true and resets checkbox', async () => {
			const onSendMessage = jest.fn();
			render(<Render context={{ tmid: 'tmid', onSendMessage }} action={{ kind: 'quote', messageIds: ['abc'] }} />);
			await screen.findByTestId('composer-quote-abc');
			await user.press(screen.getByTestId('message-composer-send-to-channel'));
			await screen.findByTestId('send-to-channel-checked');
			await user.type(screen.getByTestId('message-composer-input-thread'), 'also in channel');
			await user.press(screen.getByTestId('message-composer-send'));
			expect(onSendMessage).toHaveBeenCalledTimes(1);
			expect(onSendMessage).toHaveBeenCalledWith(expect.stringContaining('also in channel'), true);
			expect(await screen.findByTestId('send-to-channel-unchecked')).toBeOnTheScreen();
		});
	});

	describe('Audio', () => {
		test('requests undetermined microphone permission before recording', async () => {
			jest.mocked(getRecordingPermissionsAsync).mockResolvedValueOnce({
				status: PermissionStatus.UNDETERMINED,
				granted: false,
				canAskAgain: true,
				expires: 'never'
			});
			jest.mocked(requestRecordingPermissionsAsync).mockClear();
			render(<Render />);
			await user.press(screen.getByTestId('message-composer-send-audio'));
			expect(requestRecordingPermissionsAsync).toHaveBeenCalled();
			expect(screen.queryByTestId('message-composer-send-audio')).not.toBeOnTheScreen();
		});

		test('exits recording when recorder preparation fails', async () => {
			const error = new Error('Failed to prepare recorder');
			const { result } = renderHook(() => useAudioRecorder(RECORDING_SETTINGS));
			const recorder = result.current;
			jest.mocked(recorder.prepareToRecordAsync).mockRejectedValueOnce(error);
			jest.mocked(useAudioRecorder).mockReturnValueOnce(recorder);
			render(<Render />);
			await user.press(screen.getByTestId('message-composer-send-audio'));
			await waitFor(() => expect(log).toHaveBeenCalledWith(error));
			expect(screen.getByTestId('message-composer-send-audio')).toBeOnTheScreen();
			expect(recorder.record).not.toHaveBeenCalled();
		});

		test('shows the recording controls after pressing Record', async () => {
			render(<Render />);
			await user.press(screen.getByTestId('message-composer-send-audio'));
			expect(await screen.findByTestId('message-composer-delete-audio')).toBeOnTheScreen();
		});
	});

	describe('Attachments', () => {
		const attachment = {
			filename: 'IMG_2444.png',
			size: 1234,
			mime: 'image/png',
			path: 'file:///tmp/IMG_2444.png',
			canUpload: true
		} as IShareAttachment;

		beforeEach(() => {
			(sendFileMessage as jest.Mock).mockClear();
		});

		test('shows inline attachments and remove button', async () => {
			render(
				<Render>
					<AttachmentSeeder attachments={[attachment]} />
				</Render>
			);

			await screen.findByTestId('message-composer-attachments');
			expect(screen.getByTestId('message-composer-attachment-0')).toBeOnTheScreen();
			expect(screen.getByTestId('message-composer-send')).toBeOnTheScreen();
			expect(screen.queryByTestId('message-composer-send-audio')).not.toBeOnTheScreen();

			await user.press(screen.getByTestId('message-composer-remove-attachment-0'));

			await waitFor(() => expect(screen.queryByTestId('message-composer-attachments')).not.toBeOnTheScreen());
			expect(screen.getByTestId('message-composer-send-audio')).toBeOnTheScreen();
		});

		test('sends composer attachments from the room instead of delegating to onSendMessage', async () => {
			const onSendMessage = jest.fn();
			render(
				<Render context={{ onSendMessage }}>
					<AttachmentSeeder attachments={[attachment]} />
				</Render>
			);

			await screen.findByTestId('message-composer-attachment-0');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'caption');
			await user.press(screen.getByTestId('message-composer-send'));

			await waitFor(() =>
				expect(sendFileMessage).toHaveBeenCalledWith(
					'rid',
					expect.objectContaining({
						name: 'IMG_2444.png',
						path: 'file:///tmp/IMG_2444.png',
						msg: 'caption',
						type: 'image/png'
					}),
					undefined,
					'https://open.rocket.chat',
					expect.objectContaining({ id: 'abc' })
				)
			);
			expect(onSendMessage).not.toHaveBeenCalled();
			expect(screen.queryByTestId('message-composer-attachments')).not.toBeOnTheScreen();
		});

		test('clears attachments and quotes when sending starts and keeps text typed while uploading', async () => {
			let resolveUpload!: () => void;
			const composerRef = { current: null } as RefObject<IMessageComposerRef | null>;
			(sendFileMessage as jest.Mock).mockImplementationOnce(() => new Promise<void>(resolve => (resolveUpload = resolve)));
			render(
				<Render forwardedRef={composerRef} action={{ kind: 'quote', messageIds: ['abc'] }}>
					<AttachmentSeeder attachments={[attachment]} />
				</Render>
			);
			await screen.findByTestId('message-composer-attachment-0');
			await screen.findByTestId('composer-quote-abc');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'caption');
			await user.press(screen.getByTestId('message-composer-send'));
			await waitFor(() => expect(sendFileMessage).toHaveBeenCalled());
			expect(screen.queryByTestId('message-composer-attachments')).not.toBeOnTheScreen();
			expect(screen.queryByTestId('composer-quote-abc')).not.toBeOnTheScreen();
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'typed while uploading');
			await act(() => {
				resolveUpload();
				return Promise.resolve();
			});

			expect(composerRef.current?.getText()).toBe('typed while uploading');
		});

		describe('paste', () => {
			const pastedImage = {
				nativeEvent: {
					files: [{ uri: 'file:///tmp/PastedMedia/pasted.png', type: 'image/png', fileName: 'pasted.png', fileSize: 2048 }]
				}
			};

			beforeEach(() => {
				mockedStore.dispatch(selectServerRequest('https://open.rocket.chat', '8.4.0'));
			});

			afterEach(() => {
				mockedStore.dispatch(selectServerRequest('https://open.rocket.chat', '6.4.0'));
				mockedStore.dispatch(setPermissions({ 'mobile-upload-file': ['user'] }));
			});

			test('adds a pasted image as a composer attachment', async () => {
				render(<Render />);

				await fireEvent(screen.getByTestId('message-composer-input'), 'pasteFiles', pastedImage);

				await screen.findByTestId('message-composer-attachment-0');
				expect(screen.getByTestId('message-composer-send')).toBeOnTheScreen();
			});

			test('ignores a pasted image while editing a message', async () => {
				await renderAndFlush(<Render action={{ kind: 'edit', messageId: 'messageId' }} />);

				await fireEvent(screen.getByTestId('message-composer-input'), 'pasteFiles', pastedImage);

				expect(screen.queryByTestId('message-composer-attachment-0')).not.toBeOnTheScreen();
			});

			test('ignores a pasted image without upload permission', async () => {
				mockedStore.dispatch(setPermissions({ 'mobile-upload-file': ['admin'] }));
				await renderAndFlush(<Render />);

				await fireEvent(screen.getByTestId('message-composer-input'), 'pasteFiles', pastedImage);

				expect(screen.queryByTestId('message-composer-attachment-0')).not.toBeOnTheScreen();
			});
		});

		test('leaves a failed upload to the upload banner instead of refilling the composer', async () => {
			(sendFileMessage as jest.Mock).mockRejectedValueOnce(new Error('upload failed'));
			const composerRef = { current: null } as RefObject<IMessageComposerRef | null>;
			render(
				<Render forwardedRef={composerRef} action={{ kind: 'quote', messageIds: ['abc'] }}>
					<AttachmentSeeder attachments={[attachment]} />
				</Render>
			);
			await screen.findByTestId('message-composer-attachment-0');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'caption');
			await user.press(screen.getByTestId('message-composer-send'));

			await waitFor(() => expect(sendFileMessage).toHaveBeenCalled());
			expect(composerRef.current?.getText()).toBe('');
			expect(screen.queryByTestId('message-composer-attachments')).not.toBeOnTheScreen();
			expect(screen.queryByTestId('composer-quote-abc')).not.toBeOnTheScreen();
		});

		test('puts the text, attachment and quote back when the upload failed before it was saved', async () => {
			(sendFileMessage as jest.Mock).mockRejectedValueOnce(new UploadNotSavedError(new Error('database write failed')));
			const composerRef = { current: null } as RefObject<IMessageComposerRef | null>;
			render(
				<Render forwardedRef={composerRef} action={{ kind: 'quote', messageIds: ['abc'] }}>
					<AttachmentSeeder attachments={[attachment]} />
				</Render>
			);
			await screen.findByTestId('message-composer-attachment-0');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'caption');
			await user.press(screen.getByTestId('message-composer-send'));

			await waitFor(() => expect(composerRef.current?.getText()).toBe('caption'));
			expect(screen.getByTestId('message-composer-attachment-0')).toBeOnTheScreen();
			expect(screen.getByTestId('composer-quote-abc')).toBeOnTheScreen();
		});

		test('adds the caption of a returned file to the text typed after sending it', async () => {
			let failSave: (error: unknown) => void = () => {};
			(sendFileMessage as jest.Mock).mockImplementationOnce(
				() =>
					new Promise((_resolve, reject) => {
						failSave = reject;
					})
			);
			const composerRef = { current: null } as RefObject<IMessageComposerRef | null>;
			render(
				<Render forwardedRef={composerRef}>
					<AttachmentSeeder attachments={[attachment]} />
				</Render>
			);
			await screen.findByTestId('message-composer-attachment-0');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'caption');
			await user.press(screen.getByTestId('message-composer-send'));
			await waitFor(() => expect(sendFileMessage).toHaveBeenCalled());
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'newer text');

			act(() => failSave(new UploadNotSavedError(new Error('database write failed'))));

			await waitFor(() => expect(composerRef.current?.getText()).toBe('newer text\ncaption'));
		});

		test.each<[string, TMessageActionState]>([
			['without a quote', null],
			['with a quote', { kind: 'quote', messageIds: ['abc'] }]
		])('returns a file sent %s with its text and quote once an edit started during the send ends', async (_name, action) => {
			let failSave: (error: unknown) => void = () => {};
			(sendFileMessage as jest.Mock).mockImplementationOnce(
				() =>
					new Promise((_resolve, reject) => {
						failSave = reject;
					})
			);
			const composerRef = { current: null } as RefObject<IMessageComposerRef | null>;
			const messageActionStore = createMessageActionStore(action);
			render(
				<Render forwardedRef={composerRef} actionStore={messageActionStore}>
					<AttachmentSeeder attachments={[attachment]} />
				</Render>
			);
			await screen.findByTestId('message-composer-attachment-0');
			await fireEvent.changeText(screen.getByTestId('message-composer-input'), 'caption');
			await user.press(screen.getByTestId('message-composer-send'));
			await waitFor(() => expect(sendFileMessage).toHaveBeenCalled());

			act(() => messageActionStore.getState().actions.requestEditing('messageId'));
			act(() => failSave(new UploadNotSavedError(new Error('database write failed'))));

			await act(async () => {});
			expect(screen.queryByTestId('message-composer-attachment-0')).not.toBeOnTheScreen();
			expect(messageActionStore.getState().action).toEqual({ kind: 'edit', messageId: 'messageId' });

			act(() => messageActionStore.getState().actions.clear());

			await waitFor(() => expect(composerRef.current?.getText()).toBe('caption'));
			expect(screen.getByTestId('message-composer-attachment-0')).toBeOnTheScreen();
			expect(messageActionStore.getState().action).toEqual(action);
		});
	});
});
