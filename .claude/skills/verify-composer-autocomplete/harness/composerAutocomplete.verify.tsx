import fs from 'fs';
import path from 'path';
import { createRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { ComposerInput } from '../../../../app/containers/MessageComposer/components/ComposerInput';
import {
	MessageComposerProvider,
	useAutocompleteParams,
	useMessageComposerApi
} from '../../../../app/containers/MessageComposer/context';
import { ComposerProvider } from '../../../../app/containers/MessageComposer/ComposerStore';
import { createMessageActionStore, MessageActionProvider } from '../../../../app/containers/message/stores/MessageActionStore';
import { type IComposerInput } from '../../../../app/containers/MessageComposer/interfaces';
import { getMentionRegexp } from '../../../../app/containers/MessageComposer/helpers/getMentionRegexp';
import { getAutocompleteTrigger } from '../../../../app/containers/MessageComposer/helpers/getAutocompleteTrigger';
import native2143Failures from './native2143Failures.json';

jest.mock('react-native', () => {
	const actual = jest.requireActual('react-native');
	const React = jest.requireActual('react');
	class MockTextInput extends React.Component {
		clear = jest.fn();
		focus = jest.fn();
		setNativeProps = jest.fn();
		setSelection = jest.fn();
		render() {
			return React.createElement('TextInput', this.props);
		}
	}
	const mocked = Object.create(Object.getPrototypeOf(actual));
	for (const key of Object.getOwnPropertyNames(actual)) {
		if (key !== 'TextInput') {
			Object.defineProperty(mocked, key, Object.getOwnPropertyDescriptor(actual, key)!);
		}
	}
	mocked.TextInput = MockTextInput;
	return mocked;
});

jest.mock('react-redux', () => ({ useDispatch: jest.fn(() => jest.fn()) }));
jest.mock('@react-navigation/native', () => ({
	useRoute: jest.fn(() => ({ params: {} })),
	useFocusEffect: jest.fn()
}));
jest.mock('~/lib/hooks/useAltTextSupported', () => ({
	useAltTextSupported: jest.fn(() => false)
}));
jest.mock('~/lib/hooks/useMasterDetail', () => ({
	useMasterDetail: jest.fn(() => false)
}));
jest.mock('~/lib/methods/helpers/externalInput', () => ({
	isExternalKeyboardConnected: jest.fn(() => false)
}));
jest.mock('~/containers/MessageComposer/hooks/useIOSBackSwipeHandler', () => ({
	__esModule: true,
	default: jest.fn(() => ({ iOSBackSwipe: { current: false } }))
}));
jest.mock('~/containers/MessageComposer/hooks/useAutoSaveDraft', () => ({
	useAutoSaveDraft: jest.fn(() => ({ saveDraft: jest.fn() }))
}));
jest.mock('~/containers/MessageComposer/hooks/usePasteMedia', () => ({
	usePasteMedia: jest.fn(() => ({ enabled: true, onPasteFiles: jest.fn() }))
}));
jest.mock('~/lib/methods/draftMessage', () => ({
	loadDraftMessage: jest.fn(() => Promise.resolve(undefined))
}));
jest.mock('~/lib/database/services/Message', () => ({
	getMessageById: jest.fn(() => Promise.resolve(null))
}));

let mockIsIOS = true;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperty({ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') }, 'isIOS', { get: () => mockIsIOS })
);

type Platform = 'ios' | 'android';
type NativeEvent = { kind: 'change'; text: string; cursor: 0 } | { kind: 'selection'; text: ''; cursor: number };

const debounceMs = 500;
const animationFrameMs = 16;
const selectionTimerMs = 50;
const picked = ':tropical_fish: ';
const composerState = {
	rid: 'room-1',
	t: 'c',
	tmid: undefined,
	roomTitle: 'Room',
	sharing: false,
	onRemoveQuoteMessage: jest.fn()
};

const Probes = ({ onApi }: { onApi: (api: ReturnType<typeof useMessageComposerApi>) => void }) => {
	const params = useAutocompleteParams();
	onApi(useMessageComposerApi());
	return <Text testID='autocomplete'>{params.type ?? 'closed'}</Text>;
};

const renderComposer = () => {
	const composerRef = createRef<IComposerInput>();
	const inputRef = createRef<any>();
	let composerApi: ReturnType<typeof useMessageComposerApi> | undefined;
	render(
		<MessageActionProvider store={createMessageActionStore()}>
			<ComposerProvider {...(composerState as any)}>
				<MessageComposerProvider>
					<>
						<ComposerInput ref={composerRef} inputRef={inputRef} />
						<Probes
							onApi={api => {
								composerApi = api;
							}}
						/>
					</>
				</MessageComposerProvider>
			</ComposerProvider>
		</MessageActionProvider>
	);
	fireEvent(screen.getByTestId('message-composer-input'), 'focus');
	return {
		composerRef,
		nativeNode: inputRef.current,
		closeList: () => composerApi?.setAutocompleteParams({ text: '', type: null, params: '' })
	};
};

const recordedComposer = (platform: Platform) => {
	mockIsIOS = platform === 'ios';
	const { composerRef, nativeNode, closeList } = renderComposer();
	const native = { text: '', cursor: 0 };
	const events: NativeEvent[] = [];
	const observations: object[] = [];
	const input = () => screen.getByTestId('message-composer-input');
	const listState = () => (screen.getByTestId('autocomplete').props.children === 'closed' ? 'closed' : 'open');

	const moveNativeCursorFromJs = (cursor: number) => {
		if (platform === 'android' && cursor !== native.cursor) {
			events.push({ kind: 'selection', text: '', cursor });
		}
		native.cursor = cursor;
	};
	nativeNode.setNativeProps.mockImplementation(({ text }: { text?: string }) => {
		if (text === undefined || text === native.text) return;
		native.text = text;
		moveNativeCursorFromJs(text.length);
	});
	nativeNode.clear.mockImplementation(() => {
		native.text = '';
		moveNativeCursorFromJs(0);
	});
	nativeNode.setSelection.mockImplementation((start: number, end: number) => moveNativeCursorFromJs(Math.max(start, end)));

	const observe = (action?: string, params?: unknown[]) => {
		observations.push({
			...(action && { action }),
			...(params && { params }),
			state: {
				platform,
				nativeText: native.text,
				nativeCursor: native.cursor,
				events: [...events],
				selectionRef: composerRef.current!.getSelection().end,
				keyboardOff: input().props.autoCorrect === false,
				list: listState()
			}
		});
	};

	const deliverEvents = () => {
		while (events.length) {
			const event = events.shift()!;
			if (event.kind === 'change') {
				fireEvent.changeText(input(), event.text);
				observe('DeliverChange');
			} else {
				fireEvent(input(), 'selectionChange', {
					nativeEvent: {
						selection: { start: event.cursor, end: event.cursor }
					}
				});
				observe('DeliverSelection');
			}
		}
	};

	const advance = (ms: number, action: string) => {
		act(() => jest.advanceTimersByTime(ms));
		observe(action);
		deliverEvents();
	};

	observe();

	return {
		type: (text: string, order: 'changeFirst' | 'selectionFirst' = 'changeFirst') => {
			native.text = text;
			native.cursor = text.length;
			const change: NativeEvent = { kind: 'change', text, cursor: 0 };
			const selection: NativeEvent = {
				kind: 'selection',
				text: '',
				cursor: text.length
			};
			events.push(...(order === 'changeFirst' ? [change, selection] : [selection, change]));
			observe('Type', [text]);
			deliverEvents();
		},
		moveCursor: (cursor: number) => {
			native.cursor = cursor;
			events.push({ kind: 'selection', text: '', cursor });
			observe('MoveCursor', [cursor]);
			deliverEvents();
		},
		debounceFires: () => advance(debounceMs, 'DebounceFires'),
		pick: (typeBeforeSelectionTimer?: () => void) => {
			act(() => {
				composerRef.current!.onAutocompleteItemSelected({
					id: 'tropical_fish',
					emoji: 'tropical_fish',
					type: ':'
				});
			});
			observe('PickSuggestion');
			deliverEvents();
			advance(animationFrameMs, 'StopFrameRuns');
			typeBeforeSelectionTimer?.();
			advance(selectionTimerMs - animationFrameMs, 'SelectionTimerFires');
		},
		debounceFiresAfterPick: () => advance(debounceMs - selectionTimerMs, 'DebounceFires'),
		send: () => {
			act(() => {
				closeList();
				composerRef.current!.getTextAndClear();
			});
			observe('Send');
			deliverEvents();
		},
		listState,
		save: (name: string) => {
			const traceDir = process.env.VERIFY_TRACE_DIR;
			if (traceDir) {
				fs.writeFileSync(path.join(traceDir, `${name}.jsonl`), `${observations.map(line => JSON.stringify(line)).join('\n')}\n`);
			}
		}
	};
};

describe('composer autocomplete, recorded against the model', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => {
		jest.useRealTimers();
		mockIsIOS = true;
	});

	it('type-and-pick: the list opens on a trigger word and a pick closes it', () => {
		const composer = recordedComposer('ios');
		composer.type(':tro');
		composer.debounceFires();
		composer.pick();
		expect(composer.listState()).toBe('closed');
		composer.save('type-and-pick');
	});

	it('selection-first: the keyboard sends the cursor before the text, and a space ends the trigger word', () => {
		const composer = recordedComposer('ios');
		composer.type(':tro', 'selectionFirst');
		composer.debounceFires();
		composer.type(':trop', 'selectionFirst');
		composer.type(':trop ', 'selectionFirst');
		composer.debounceFires();
		expect(composer.listState()).toBe('closed');
		composer.save('selection-first');
	});

	it('move-cursor: moving the cursor out of the trigger word gives corrections back', () => {
		const composer = recordedComposer('ios');
		composer.type(':tro');
		composer.debounceFires();
		composer.moveCursor(0);
		composer.moveCursor(4);
		composer.type('');
		composer.debounceFires();
		composer.save('move-cursor');
	});

	it('send-before-debounce: Send within 500 ms of the last letter reopens the list on the empty composer (finding)', () => {
		const composer = recordedComposer('ios');
		composer.type(':tro');
		composer.send();
		composer.debounceFires();
		expect(composer.listState()).toBe('open');
		composer.save('send-before-debounce');
	});

	it('type-before-selection-timer: corrections follow the cursor when the 50 ms timer moves it out of a word typed after a pick', () => {
		const composer = recordedComposer('ios');
		composer.type(':tro');
		composer.debounceFires();
		composer.pick(() => composer.type(`${picked}:`));
		composer.debounceFires();
		expect(composer.listState()).toBe('closed');
		composer.save('type-before-selection-timer');
	});

	it('pick-before-debounce: a pick within 500 ms of the last letter reopens the list (finding)', () => {
		const composer = recordedComposer('ios');
		composer.type(':tro');
		composer.debounceFires();
		composer.type(':trop');
		composer.pick();
		expect(composer.listState()).toBe('closed');
		composer.debounceFiresAfterPick();
		expect(composer.listState()).toBe('open');
		composer.save('pick-before-debounce');
	});

	it('android-type: on Android corrections switch with the list, not with each keystroke', () => {
		const composer = recordedComposer('android');
		composer.type(':tro');
		composer.debounceFires();
		expect(composer.listState()).toBe('open');
		composer.type(':trop');
		composer.type(':trop ');
		composer.debounceFires();
		expect(composer.listState()).toBe('closed');
		composer.save('android-type');
	});

	it('android-pick: text set from JS sends selection events on Android', () => {
		const composer = recordedComposer('android');
		composer.type(':tro');
		composer.debounceFires();
		composer.pick();
		composer.send();
		expect(composer.listState()).toBe('closed');
		composer.save('android-pick');
	});
});

const alphabet = [' ', 'a', '@'];
const textsUpTo = (length: number): string[] =>
	length === 0
		? ['']
		: [
				...textsUpTo(length - 1),
				...textsUpTo(length - 1)
					.filter(text => text.length === length - 1)
					.flatMap(text => alphabet.map(letter => text + letter))
			];

describe('picking a mention replaces the word at the cursor', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it('keeps the rest of the message for every text of up to 5 letters, except the known NATIVE-2143 inputs', () => {
		const { composerRef, nativeNode } = renderComposer();
		const input = screen.getByTestId('message-composer-input');
		const failures: string[] = [];
		let checked = 0;
		for (const text of textsUpTo(5)) {
			for (let cursor = 0; cursor <= text.length; cursor += 1) {
				if (getAutocompleteTrigger(text, { start: cursor, end: cursor }, { roomType: 'c' })?.type !== '@') continue;
				fireEvent.changeText(input, text);
				fireEvent(input, 'selectionChange', {
					nativeEvent: { selection: { start: cursor, end: cursor } }
				});
				nativeNode.setNativeProps.mockClear();
				act(() => {
					composerRef.current!.onAutocompleteItemSelected({
						id: 'u1',
						title: 'bo',
						subtitle: 'bo',
						t: 'd',
						type: '@'
					});
				});
				act(() => jest.runOnlyPendingTimers());
				const inserted: string = nativeNode.setNativeProps.mock.calls[0][0].text;
				const expected = `${text.slice(0, cursor).replace(getMentionRegexp(), '')}bo ${text.slice(cursor)}`;
				checked += 1;
				if (inserted.trim() !== expected.trim()) {
					failures.push(
						`${JSON.stringify(text)} cursor ${cursor}: ${JSON.stringify(inserted)}, expected ${JSON.stringify(expected)}`
					);
				}
			}
		}
		console.log(`NATIVE-2143 ${failures.length} of ${checked} picks keep the message wrong; first: ${failures[0] ?? 'none'}`);
		expect(failures).toEqual(native2143Failures);
	});
});
