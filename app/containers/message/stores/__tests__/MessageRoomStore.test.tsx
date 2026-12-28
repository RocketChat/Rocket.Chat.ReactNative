import { memo } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Provider } from 'react-redux';

import {
	MessageRoomProvider,
	type MessageRoomState,
	useAutoTranslate,
	useBlockAction,
	useIsArchived,
	useMessageUser,
	useNavToRoomInfo,
	useReactionInit,
	useRoomTranslateLanguage,
	useShowAttachment,
	useShowRealName,
	useTimeFormat
} from '../MessageRoomStore';
import { mockedStore } from '~/reducers/mockedStore';
import { updateSettings } from '~/actions/settings';
import { SubscriptionType } from '~/definitions/ISubscription';

describe('MessageRoomStore', () => {
	describe('outside a MessageRoomProvider', () => {
		let consoleErrorSpy: jest.SpyInstance;

		beforeEach(() => {
			consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
		});

		afterEach(() => {
			consoleErrorSpy.mockRestore();
		});

		it('useIsArchived throws', () => {
			const Consumer = () => {
				useIsArchived();
				return null;
			};
			expect(() => render(<Consumer />)).toThrow('Message room hooks must be used within a MessageRoomProvider');
		});
	});

	it('mirrors updated provider props into the store after mount', () => {
		const spy = jest.fn();
		const Consumer = () => {
			spy(useTimeFormat());
			return null;
		};
		const wrap = (timeFormat: string) => (
			<Provider store={mockedStore}>
				<MessageRoomProvider timeFormat={timeFormat}>
					<Consumer />
				</MessageRoomProvider>
			</Provider>
		);

		const { rerender } = render(wrap('MMM Do YYYY'));
		expect(spy).toHaveBeenLastCalledWith('MMM Do YYYY');

		act(() => rerender(wrap('h:mm a')));
		expect(spy).toHaveBeenLastCalledWith('h:mm a');
	});

	it('does not subscribe to Message_TimeFormat when a timeFormat prop is passed', () => {
		const spy = jest.fn();
		const Consumer = () => {
			spy(useTimeFormat());
			return null;
		};

		render(
			<Provider store={mockedStore}>
				<MessageRoomProvider timeFormat='literal-format'>
					<Consumer />
				</MessageRoomProvider>
			</Provider>
		);
		expect(spy).toHaveBeenLastCalledWith('literal-format');
		const callsBefore = spy.mock.calls.length;

		act(() => {
			mockedStore.dispatch(updateSettings('Message_TimeFormat', 'h:mm a'));
		});

		expect(spy.mock.calls.length).toBe(callsBefore);
		expect(spy).toHaveBeenLastCalledWith('literal-format');
	});

	it('uses the Message_TimeFormat setting when no timeFormat prop is passed', () => {
		mockedStore.dispatch(updateSettings('Message_TimeFormat', 'MMM Do YYYY'));

		const spy = jest.fn();
		const Consumer = () => {
			spy(useTimeFormat());
			return null;
		};

		render(
			<Provider store={mockedStore}>
				<MessageRoomProvider>
					<Consumer />
				</MessageRoomProvider>
			</Provider>
		);
		expect(spy).toHaveBeenLastCalledWith('MMM Do YYYY');

		act(() => {
			mockedStore.dispatch(updateSettings('Message_TimeFormat', 'h:mm a'));
		});

		expect(spy).toHaveBeenLastCalledWith('h:mm a');
	});

	it('propagates a reactive prop change without re-rendering an unrelated consumer', () => {
		const timeFormatSpy = jest.fn();
		const autoTranslateSpy = jest.fn();
		// memoized so re-renders only come from the store notifying its own subscription,
		// not from the parent tree re-rendering with a new element identity
		const TimeFormatConsumer = memo(() => {
			timeFormatSpy(useTimeFormat());
			return null;
		});
		const AutoTranslateConsumer = memo(() => {
			autoTranslateSpy(useAutoTranslate());
			return null;
		});

		const wrap = (autoTranslateRoom: boolean) => (
			<Provider store={mockedStore}>
				<MessageRoomProvider timeFormat='fixed-format' autoTranslateRoom={autoTranslateRoom}>
					<TimeFormatConsumer />
					<AutoTranslateConsumer />
				</MessageRoomProvider>
			</Provider>
		);

		const { rerender } = render(wrap(false));
		expect(autoTranslateSpy).toHaveBeenLastCalledWith({ autoTranslateRoom: false, autoTranslateLanguage: undefined });
		const timeFormatCallsBefore = timeFormatSpy.mock.calls.length;

		act(() => rerender(wrap(true)));

		expect(autoTranslateSpy).toHaveBeenLastCalledWith({ autoTranslateRoom: true, autoTranslateLanguage: undefined });
		expect(timeFormatSpy.mock.calls.length).toBe(timeFormatCallsBefore);
	});

	describe('room translate language', () => {
		const languageSpy = jest.fn();
		const LanguageConsumer = memo(() => {
			languageSpy(useRoomTranslateLanguage());
			return null;
		});
		const wrap = (autoTranslateRoom: boolean, autoTranslateLanguage?: string) => (
			<Provider store={mockedStore}>
				<MessageRoomProvider
					timeFormat='fixed-format'
					autoTranslateRoom={autoTranslateRoom}
					autoTranslateLanguage={autoTranslateLanguage}>
					<LanguageConsumer />
				</MessageRoomProvider>
			</Provider>
		);

		beforeEach(() => languageSpy.mockClear());

		it('does not re-render consumers when the language arrives for a room without auto-translate', () => {
			const { rerender } = render(wrap(false));
			const callsBefore = languageSpy.mock.calls.length;

			act(() => rerender(wrap(false, 'en')));

			expect(languageSpy.mock.calls.length).toBe(callsBefore);
			expect(languageSpy).toHaveBeenLastCalledWith(undefined);
		});

		it('exposes the language once the room auto-translates', () => {
			const { rerender } = render(wrap(false, 'en'));

			act(() => rerender(wrap(true, 'en')));

			expect(languageSpy).toHaveBeenLastCalledWith('en');
		});
	});

	it('resyncs archived when a room gets archived mid-session', () => {
		const spy = jest.fn();
		const Consumer = () => {
			spy(useIsArchived());
			return null;
		};
		const wrap = (archived: boolean) => (
			<Provider store={mockedStore}>
				<MessageRoomProvider timeFormat='fixed-format' archived={archived}>
					<Consumer />
				</MessageRoomProvider>
			</Provider>
		);

		const { rerender } = render(wrap(false));
		expect(spy).toHaveBeenLastCalledWith(false);

		act(() => rerender(wrap(true)));
		expect(spy).toHaveBeenLastCalledWith(true);
	});

	describe('message settings', () => {
		it('follows the real name setting', () => {
			const spy = jest.fn();
			const Consumer = () => {
				spy(useShowRealName());
				return null;
			};
			mockedStore.dispatch(updateSettings('UI_Use_Real_Name', false));
			render(
				<Provider store={mockedStore}>
					<MessageRoomProvider timeFormat='fixed-format'>
						<Consumer />
					</MessageRoomProvider>
				</Provider>
			);
			expect(spy).toHaveBeenLastCalledWith(false);

			act(() => {
				mockedStore.dispatch(updateSettings('UI_Use_Real_Name', true));
			});

			expect(spy).toHaveBeenLastCalledWith(true);
		});

		it('does not re-render consumers when an unrelated setting changes', () => {
			const spy = jest.fn();
			const Consumer = memo(() => {
				spy(useMessageUser());
				return null;
			});
			render(
				<Provider store={mockedStore}>
					<MessageRoomProvider timeFormat='fixed-format'>
						<Consumer />
					</MessageRoomProvider>
				</Provider>
			);
			const callsBefore = spy.mock.calls.length;

			act(() => {
				mockedStore.dispatch(updateSettings('Katex_Enabled', true));
			});

			expect(spy.mock.calls.length).toBe(callsBefore);
		});
	});

	describe('handlers', () => {
		const renderSpy = jest.fn();
		const BlockActionConsumer = memo(() => {
			const blockAction = useBlockAction();
			renderSpy(blockAction);
			return <Text onPress={() => blockAction?.(blockParams)}>block</Text>;
		});
		const blockParams = { actionId: 'a', appId: 'app', value: 1, blockId: 'b', rid: 'r', mid: 'm' };
		const wrap = (handlers?: MessageRoomState['handlers']) => (
			<Provider store={mockedStore}>
				<MessageRoomProvider timeFormat='fixed-format' handlers={handlers}>
					<BlockActionConsumer />
				</MessageRoomProvider>
			</Provider>
		);

		beforeEach(() => renderSpy.mockClear());

		it('calls the supplied handler on the first render', () => {
			const blockAction = jest.fn();
			render(wrap({ blockAction }));

			fireEvent.press(screen.getByText('block'));

			expect(blockAction).toHaveBeenCalledWith(blockParams);
		});

		it('exposes navToRoomInfo and showAttachment from the handlers', () => {
			const navToRoomInfo = jest.fn();
			const showAttachment = jest.fn();
			const Consumer = () => {
				const nav = useNavToRoomInfo();
				const show = useShowAttachment();
				return (
					<>
						<Text onPress={() => nav?.({ rid: 'r', t: SubscriptionType.DIRECT })}>nav</Text>
						<Text onPress={() => show?.({ title: 'file' })}>show</Text>
					</>
				);
			};
			render(
				<Provider store={mockedStore}>
					<MessageRoomProvider timeFormat='fixed-format' handlers={{ navToRoomInfo, showAttachment }}>
						<Consumer />
					</MessageRoomProvider>
				</Provider>
			);

			fireEvent.press(screen.getByText('nav'));
			fireEvent.press(screen.getByText('show'));

			expect(navToRoomInfo).toHaveBeenCalledWith({ rid: 'r', t: SubscriptionType.DIRECT });
			expect(showAttachment).toHaveBeenCalledWith({ title: 'file' });
		});

		it('calls the latest handler without re-rendering consumers when the handlers object is rebuilt', () => {
			const first = jest.fn();
			const second = jest.fn();
			const { rerender } = render(wrap({ blockAction: first }));
			const renderCallsBefore = renderSpy.mock.calls.length;

			act(() => rerender(wrap({ blockAction: second })));
			fireEvent.press(screen.getByText('block'));

			expect(renderSpy.mock.calls.length).toBe(renderCallsBefore);
			expect(second).toHaveBeenCalledWith(blockParams);
			expect(first).not.toHaveBeenCalled();
		});

		it('stays undefined until the provider supplies the handler', () => {
			const blockAction = jest.fn();
			const { rerender } = render(wrap());
			expect(renderSpy).toHaveBeenLastCalledWith(undefined);

			act(() => rerender(wrap({ blockAction })));
			fireEvent.press(screen.getByText('block'));

			expect(blockAction).toHaveBeenCalledWith(blockParams);
		});
	});

	describe('live callbacks', () => {
		const wrap = (reactionInit?: MessageRoomState['reactionInit']) => (
			<Provider store={mockedStore}>
				<MessageRoomProvider timeFormat='fixed-format' reactionInit={reactionInit}>
					<ReactionInitConsumer />
				</MessageRoomProvider>
			</Provider>
		);

		const renderSpy = jest.fn();
		const ReactionInitConsumer = memo(() => {
			const reactionInit = useReactionInit();
			renderSpy(reactionInit);
			return <Text onPress={() => reactionInit?.('message-id')}>reaction</Text>;
		});

		beforeEach(() => renderSpy.mockClear());

		it('invokes the latest callback after a rerender', () => {
			const first = jest.fn();
			const second = jest.fn();

			const { rerender } = render(wrap(first));
			act(() => rerender(wrap(second)));

			fireEvent.press(screen.getByText('reaction'));

			expect(second).toHaveBeenCalledWith('message-id');
			expect(first).not.toHaveBeenCalled();
		});

		it('keeps the callback identity stable across rerenders', () => {
			const { rerender } = render(wrap(jest.fn()));
			const renderCallsBefore = renderSpy.mock.calls.length;

			act(() => rerender(wrap(jest.fn())));

			expect(renderSpy.mock.calls.length).toBe(renderCallsBefore);
		});

		it('stays undefined when the provider does not supply the callback', () => {
			render(wrap());

			expect(renderSpy).toHaveBeenLastCalledWith(undefined);
		});

		it('becomes defined when the provider starts supplying the callback', () => {
			const reactionInit = jest.fn();
			const { rerender } = render(wrap());
			expect(renderSpy).toHaveBeenLastCalledWith(undefined);

			act(() => rerender(wrap(reactionInit)));
			fireEvent.press(screen.getByText('reaction'));

			expect(reactionInit).toHaveBeenCalledWith('message-id');
		});
	});
});
