import { createRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { ComposerInput } from '../ComposerInput';
import { MessageComposerProvider, useAutocompleteParams, useFocused } from '../../context';
import { ComposerProvider } from '../../ComposerStore';
import { createMessageActionStore, MessageActionProvider } from '~/containers/message/stores/MessageActionStore';
import { type IComposerInput, type TAutocompleteItem } from '../../interfaces';
import { emitter } from '~/lib/methods/helpers/emitter';
import { loadDraftMessage } from '~/lib/methods/draftMessage';
import { getMessageById } from '~/lib/database/services/Message';

jest.mock('react-native', () => {
	const actual = jest.requireActual('react-native');
	const React = jest.requireActual('react');
	const NativeTextInput = React.forwardRef((props: Record<string, unknown>, ref: unknown) => {
		const nativeNode = React.useRef({
			clear: jest.fn(),
			focus: jest.fn(),
			setNativeProps: jest.fn(),
			setSelection: jest.fn()
		}).current;
		React.useImperativeHandle(ref, () => nativeNode, []);
		return React.createElement('TextInput', props);
	});
	const mocked = Object.create(Object.getPrototypeOf(actual));
	for (const key of Object.getOwnPropertyNames(actual)) {
		if (key !== 'TextInput') {
			Object.defineProperty(mocked, key, Object.getOwnPropertyDescriptor(actual, key)!);
		}
	}
	mocked.TextInput = NativeTextInput;
	return mocked;
});

jest.mock('react-redux', () => ({ useDispatch: jest.fn(() => jest.fn()) }));
jest.mock('@react-navigation/native', () => ({
	useRoute: jest.fn(() => ({ params: {} })),
	useFocusEffect: jest.requireActual('react').useEffect
}));
jest.mock('~/lib/hooks/useAltTextSupported', () => ({ useAltTextSupported: jest.fn(() => false) }));
jest.mock('~/lib/hooks/useMasterDetail', () => ({ useMasterDetail: jest.fn(() => false) }));
jest.mock('~/lib/methods/helpers/externalInput', () => ({ isExternalKeyboardConnected: jest.fn(() => false) }));
jest.mock('../../hooks/useIOSBackSwipeHandler', () => ({
	__esModule: true,
	default: jest.fn(() => ({ iOSBackSwipe: { current: false } }))
}));
jest.mock('../../hooks/useAutoSaveDraft', () => ({ useAutoSaveDraft: jest.fn(() => ({ saveDraft: jest.fn() })) }));
jest.mock('../../hooks/usePasteMedia', () => ({ usePasteMedia: jest.fn(() => ({ enabled: true, onPasteFiles: jest.fn() })) }));
jest.mock('~/lib/methods/draftMessage', () => ({ loadDraftMessage: jest.fn(() => Promise.resolve(undefined)) }));
jest.mock('~/lib/database/services/Message', () => ({ getMessageById: jest.fn(() => Promise.resolve(null)) }));

let mockIsIOS = true;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperty({ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') }, 'isIOS', { get: () => mockIsIOS })
);

const mockLoadDraftMessage = loadDraftMessage as jest.Mock;
const mockGetMessageById = getMessageById as jest.Mock;

const FocusProbe = () => (useFocused() ? <Text>Focused</Text> : null);

const AutocompleteProbe = () => {
	const params = useAutocompleteParams();
	return <Text testID='autocomplete'>{`${params.type}:${params.text}`}</Text>;
};

const typeText = (
	input: ReturnType<typeof screen.getByTestId>,
	text: string,
	order: 'textFirst' | 'selectionFirst' = 'textFirst'
) => {
	const changeText = () => fireEvent.changeText(input, text);
	const moveCursorToEnd = () =>
		fireEvent(input, 'selectionChange', { nativeEvent: { selection: { start: text.length, end: text.length } } });
	if (order === 'textFirst') {
		changeText();
		moveCursorToEnd();
	} else {
		moveCursorToEnd();
		changeText();
	}
};

const composerState = {
	rid: 'room-1',
	t: 'c',
	tmid: undefined,
	roomTitle: 'Room',
	sharing: false,
	onRemoveQuoteMessage: jest.fn()
};

const renderInput = ({
	action,
	sharing = false,
	tmid
}: {
	action?: Parameters<typeof MessageActionProvider>[0]['initialAction'];
	sharing?: boolean;
	tmid?: string;
} = {}) => {
	const composerRef = createRef<IComposerInput>();
	const inputRef = createRef<any>();
	const messageActionStore = createMessageActionStore(action);
	const tree = (
		<MessageActionProvider store={messageActionStore}>
			<ComposerProvider {...(composerState as any)} sharing={sharing} tmid={tmid}>
				<MessageComposerProvider>
					<>
						<ComposerInput ref={composerRef} inputRef={inputRef} />
						<AutocompleteProbe />
						<FocusProbe />
					</>
				</MessageComposerProvider>
			</ComposerProvider>
		</MessageActionProvider>
	);
	const rendered = render(tree);
	inputRef.current?.setNativeProps.mockClear();
	return { ...rendered, composerRef, inputRef, messageActionStore };
};

const pickSuggestion = ({
	before,
	word,
	after,
	item
}: {
	before: string;
	word: string;
	after: string;
	item: TAutocompleteItem;
}) => {
	const rendered = renderInput();
	const input = screen.getByTestId('message-composer-input');
	const cursor = before.length + word.length;
	typeText(input, `${before}${word}${after}`);
	fireEvent(input, 'selectionChange', { nativeEvent: { selection: { start: cursor, end: cursor } } });
	act(() => {
		rendered.composerRef.current?.onAutocompleteItemSelected(item);
	});
	act(() => jest.advanceTimersByTime(50));
	return rendered;
};

describe('ComposerInput', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.clearAllMocks();
		mockIsIOS = true;
		mockLoadDraftMessage.mockResolvedValue(undefined);
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('waits for native focus before expanding the composer on each touch', () => {
		renderInput();
		const input = screen.getByTestId('message-composer-input');

		fireEvent(input, 'touchStart');
		expect(screen.queryByText('Focused')).toBeNull();
		fireEvent(input, 'focus');
		expect(screen.getByText('Focused')).toBeOnTheScreen();

		fireEvent(input, 'blur');
		fireEvent(input, 'touchStart');
		expect(screen.queryByText('Focused')).toBeNull();
		fireEvent(input, 'focus');
		expect(screen.getByText('Focused')).toBeOnTheScreen();
	});

	it('updates getText synchronously and trims typed text without writing it back to the native input', () => {
		const { composerRef, inputRef } = renderInput();
		const input = screen.getByTestId('message-composer-input');

		fireEvent.changeText(input, '  typed text  ');

		expect(composerRef.current?.getText()).toBe('typed text');
		expect(inputRef.current?.setNativeProps).not.toHaveBeenCalled();
		expect(inputRef.current?.clear).not.toHaveBeenCalled();
	});

	it('keeps text typed right after a clear', () => {
		const { composerRef, inputRef } = renderInput();
		const input = screen.getByTestId('message-composer-input');

		fireEvent.changeText(input, '');
		fireEvent.changeText(input, 'm6');

		expect(composerRef.current?.getText()).toBe('m6');
		expect(inputRef.current?.clear).not.toHaveBeenCalled();
	});

	it('updates getText and the native input immediately for programmatic input', () => {
		const { composerRef, inputRef } = renderInput();

		act(() => composerRef.current?.setInput('  programmatic text  '));

		expect(composerRef.current?.getText()).toBe('programmatic text');
		expect(inputRef.current?.setNativeProps).toHaveBeenCalledWith({ text: '  programmatic text  ' });
	});

	it('clears the native input after sending through a blank text, never the sent one, so a multi-line input shrinks back', () => {
		const { composerRef, inputRef } = renderInput();
		const input = screen.getByTestId('message-composer-input');
		const message = 'line 1\nline 2\nline 3\nline 4';

		fireEvent.changeText(input, message);
		let sent: string | undefined;
		act(() => {
			sent = composerRef.current?.getTextAndClear();
		});

		expect(sent).toBe(message);
		expect(composerRef.current?.getText()).toBe('');
		const nativeTexts: string[] = inputRef.current?.setNativeProps.mock.calls.map(([props]: [{ text: string }]) => props.text);
		expect(inputRef.current?.clear).toHaveBeenCalled();
		expect(nativeTexts.at(-1)).toBe('');
		expect(nativeTexts.slice(0, -1).some(text => text && text !== message)).toBe(true);
		expect(nativeTexts).not.toContain(message);
	});

	it('resets the native text prop when the user erases everything, so the same text can be set again', () => {
		const { inputRef } = renderInput();
		const input = screen.getByTestId('message-composer-input');

		fireEvent.changeText(input, '@');
		fireEvent.changeText(input, '');

		expect(inputRef.current?.setNativeProps.mock.calls).toEqual([[{ text: '' }]]);
	});

	it('passes the typed raw value to debounced autocomplete before the input text is trimmed', () => {
		const { composerRef } = renderInput();
		const input = screen.getByTestId('message-composer-input');

		fireEvent(input, 'focus');
		fireEvent.changeText(input, '@alice ');
		expect(composerRef.current?.getText()).toBe('@alice');

		act(() => jest.advanceTimersByTime(500));

		// The raw trailing space makes autocomplete stop; a trimmed value would produce an @ suggestion.
		expect(screen.getByTestId('autocomplete').props.children).toBe('null:');
	});

	it.each([
		['the text change comes first', 'textFirst'],
		['the selection change comes first', 'selectionFirst']
	] as const)('turns keyboard corrections off as soon as an autocomplete trigger is typed, when %s', (_, order) => {
		renderInput();
		const input = screen.getByTestId('message-composer-input');

		fireEvent(input, 'focus');
		expect(input.props.autoCorrect).toBeUndefined();

		typeText(input, ':tro', order);

		expect(screen.getByTestId('autocomplete').props.children).toBe('null:');
		expect(input.props).toMatchObject({ autoCorrect: false, autoCapitalize: 'none', autoComplete: 'off' });
	});

	it('gives keyboard corrections back once the cursor leaves the autocomplete word', () => {
		renderInput();
		const input = screen.getByTestId('message-composer-input');

		fireEvent(input, 'focus');
		typeText(input, ':tro');
		typeText(input, ':tro h');

		expect(input.props.autoCorrect).toBeUndefined();
	});

	it('gives keyboard corrections back after an autocomplete suggestion replaces the typed word', () => {
		const { composerRef } = renderInput();
		const input = screen.getByTestId('message-composer-input');

		fireEvent(input, 'focus');
		typeText(input, ':tro');
		act(() => jest.advanceTimersByTime(500));
		expect(screen.getByTestId('autocomplete').props.children).toBe('::tro');

		act(() => {
			composerRef.current?.onAutocompleteItemSelected({ id: 'tropical_fish', emoji: 'tropical_fish', type: ':' });
		});
		act(() => jest.runOnlyPendingTimers());

		expect(screen.getByTestId('autocomplete').props.children).toBe('null:');

		expect(input.props.autoCorrect).toBeUndefined();
	});

	it('gives keyboard corrections back after a mid-text pick, even when the message ends with another autocomplete word', () => {
		const { composerRef } = renderInput();
		const input = screen.getByTestId('message-composer-input');

		fireEvent(input, 'focus');
		typeText(input, ':tro @ali');
		fireEvent(input, 'selectionChange', { nativeEvent: { selection: { start: 4, end: 4 } } });
		expect(input.props.autoCorrect).toBe(false);

		act(() => {
			composerRef.current?.onAutocompleteItemSelected({ id: 'tropical_fish', emoji: 'tropical_fish', type: ':' });
		});

		expect(composerRef.current?.getText()).toBe(':tropical_fish:  @ali');
		expect(input.props.autoCorrect).toBeUndefined();
	});

	it('keeps keyboard corrections on Android until the autocomplete list opens, so typing past a trigger never restarts the keyboard', () => {
		mockIsIOS = false;
		renderInput();
		const input = screen.getByTestId('message-composer-input');

		fireEvent(input, 'focus');
		typeText(input, ':tro');
		expect(input.props.autoCorrect).toBeUndefined();

		act(() => jest.advanceTimersByTime(500));
		expect(screen.getByTestId('autocomplete').props.children).toBe('::tro');
		expect(input.props).toMatchObject({ autoCorrect: false, autoCapitalize: 'none', autoComplete: 'off' });

		typeText(input, ':tro h');
		expect(input.props.autoCorrect).toBe(false);
	});

	it('gives keyboard corrections back when the delayed selection moves the cursor out of a word typed in the meantime', () => {
		const { composerRef } = renderInput();
		const input = screen.getByTestId('message-composer-input');

		fireEvent(input, 'focus');
		act(() => composerRef.current?.setInput('@bo ', { start: 4, end: 4 }));
		typeText(input, '@bo @');
		expect(input.props.autoCorrect).toBe(false);

		act(() => jest.advanceTimersByTime(50));

		expect(composerRef.current?.getSelection()).toEqual({ start: 4, end: 4 });
		expect(input.props.autoCorrect).toBeUndefined();
	});

	it('delays explicit native selection by exactly 50 ms while getText is already updated', () => {
		const { composerRef, inputRef } = renderInput();

		act(() => composerRef.current?.setInput('hello', { start: 2, end: 2 }));

		expect(composerRef.current?.getText()).toBe('hello');
		expect(inputRef.current?.setSelection).not.toHaveBeenCalled();
		act(() => jest.advanceTimersByTime(49));
		expect(inputRef.current?.setSelection).not.toHaveBeenCalled();
		act(() => jest.advanceTimersByTime(1));
		expect(inputRef.current?.setSelection).toHaveBeenCalledWith(2, 2);
	});

	it.each<{ kind: string; before: string; word: string; after: string; item: TAutocompleteItem; inserted: string }>([
		{
			kind: 'mention',
			before: '\n  hello ',
			word: '@di',
			after: ' world  ',
			item: { type: '@', id: 'u1', title: 'Diego', subtitle: 'diego.mello', t: 'd' },
			inserted: '@diego.mello '
		},
		{
			kind: 'channel',
			before: '\n  hello ',
			word: '#ge',
			after: ' world  ',
			item: { type: '#', id: 'r1', title: 'General', subtitle: 'general', t: 'c' },
			inserted: '#general '
		},
		{
			kind: 'emoji',
			before: '\n  hello ',
			word: ':tro',
			after: ' world  ',
			item: { type: ':', id: 'trophy', emoji: 'trophy' },
			inserted: ':trophy: '
		},
		{
			kind: 'slash command',
			before: '',
			word: '/he',
			after: '  ',
			item: { type: '/', id: 'help', title: 'help' },
			inserted: '/help '
		}
	])(
		'replaces only the typed word when a $kind is picked in a text with spaces around it',
		({ before, word, after, item, inserted }) => {
			const { composerRef, inputRef } = pickSuggestion({ before, word, after, item });

			const newCursor = before.length + inserted.length;
			expect(inputRef.current?.setNativeProps).toHaveBeenLastCalledWith({ text: `${before}${inserted}${after}` });
			expect(inputRef.current?.setSelection).toHaveBeenLastCalledWith(newCursor, newCursor);
			expect(composerRef.current?.getText()).toBe(`${before}${inserted}${after}`.trim());
		}
	);

	it('keeps the text after the cursor when a canned response is picked in a text with spaces around it', () => {
		const { inputRef } = pickSuggestion({
			before: '\n  ',
			word: '!br',
			after: ' world  ',
			item: { type: '!', id: 'c1', title: 'brb', subtitle: 'Be right back' }
		});

		expect(inputRef.current?.setNativeProps).toHaveBeenLastCalledWith({ text: 'Be right back  world  ' });
		expect(inputRef.current?.setSelection).toHaveBeenLastCalledWith(14, 14);
	});

	it.each([
		{ kind: 'after a trailing space', text: 'hi ', selection: [3, 3], newText: 'hi **', newSelection: [4, 4] },
		{
			kind: 'around a word after leading spaces',
			text: '\n  hi all ',
			selection: [3, 5],
			newText: '\n  *hi* all ',
			newSelection: [4, 6]
		}
	])('puts the markdown markers $kind', ({ text, selection, newText, newSelection }) => {
		const { inputRef } = renderInput();
		const input = screen.getByTestId('message-composer-input');

		typeText(input, text);
		fireEvent(input, 'selectionChange', { nativeEvent: { selection: { start: selection[0], end: selection[1] } } });
		act(() => emitter.emit('addMarkdown', { style: 'bold' }));
		act(() => jest.advanceTimersByTime(50));

		expect(inputRef.current?.setNativeProps).toHaveBeenLastCalledWith({ text: newText });
		expect(inputRef.current?.setSelection).toHaveBeenLastCalledWith(...newSelection);
	});

	it('restores an empty draft text together with its Quotes', async () => {
		mockLoadDraftMessage.mockResolvedValue(JSON.stringify({ msg: '', quotes: ['quoted-message'] }));
		const { messageActionStore } = renderInput();

		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(messageActionStore.getState().action).toEqual({ kind: 'quote', messageIds: ['quoted-message'] });
	});

	it('ignores structured drafts while sharing but restores them for a Room composer', async () => {
		mockLoadDraftMessage.mockResolvedValue(JSON.stringify({ msg: 'room draft', quotes: ['room-quote'] }));
		const sharing = renderInput({ sharing: true });

		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(sharing.messageActionStore.getState().action).toBeNull();
		expect(sharing.composerRef.current?.getText()).toBe('');

		const room = renderInput({ sharing: false });
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(room.messageActionStore.getState().action).toEqual({ kind: 'quote', messageIds: ['room-quote'] });
		expect(room.composerRef.current?.getText()).toBe('room draft');
	});

	it('shows the room placeholder only while the raw input text is empty', () => {
		const { composerRef } = renderInput();
		const input = screen.getByTestId('message-composer-input');

		expect(screen.getByText('Message #Room', { includeHiddenElements: true })).toBeOnTheScreen();

		fireEvent.changeText(input, ' ');
		expect(screen.queryByText('Message #Room', { includeHiddenElements: true })).not.toBeOnTheScreen();

		act(() => composerRef.current?.setInput(''));
		expect(screen.getByText('Message #Room', { includeHiddenElements: true })).toBeOnTheScreen();
	});

	it('loads thread reply text when editing with tmid', async () => {
		mockGetMessageById.mockResolvedValue({ id: 'reply-1', msg: 'thread reply text', attachments: [] });
		const { composerRef } = renderInput({ action: { kind: 'edit', messageId: 'reply-1' }, tmid: 'thread-1' });

		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(mockGetMessageById).toHaveBeenCalledWith('reply-1', 'thread-1');
		expect(composerRef.current?.getText()).toBe('thread reply text');
	});
});
