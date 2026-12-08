import { useEffect } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import { Text, View } from 'react-native';

import {
	ActionSheetProvider,
	forceHideActionSheetRef,
	hideActionSheetRef,
	showActionSheetRef,
	useActionSheet,
	type IActionSheetProvider
} from '../Provider';

const mockPresent = jest.fn((): Promise<void> => Promise.resolve());
const mockDismiss = jest.fn(() => Promise.resolve());
let mockBackHandler: (() => boolean) | undefined;

jest.mock('@react-native-community/hooks', () => ({
	...jest.requireActual('@react-native-community/hooks'),
	useBackHandler: (cb: () => boolean) => {
		mockBackHandler = cb;
	}
}));

jest.mock('@lodev09/react-native-true-sheet', () => {
	const { forwardRef, useImperativeHandle } = require('react');
	const { View: MockView } = require('react-native');
	const MockTrueSheet = forwardRef(({ children, header }: { children: unknown; header: unknown }, ref: unknown) => {
		useImperativeHandle(ref, () => ({ present: mockPresent, dismiss: mockDismiss }));
		return (
			<MockView>
				{header}
				{children}
			</MockView>
		);
	});
	MockTrueSheet.displayName = 'TrueSheet';
	return { __esModule: true, TrueSheet: MockTrueSheet };
});

const finishPresent = () => act(() => screen.UNSAFE_getByType(TrueSheet).props.onDidPresent());
const finishDismiss = () => act(() => screen.UNSAFE_getByType(TrueSheet).props.onDidDismiss());
const flush = () => act(() => jest.runAllTimers());

const showCall = (extra = {}) => act(() => showActionSheetRef({ id: 'call', children: <Text>call sheet</Text>, ...extra }));
const showPlain = (text = 'plain sheet', extra = {}) =>
	act(() => showActionSheetRef({ children: <Text>{text}</Text>, ...extra }));

// Gets a plain sheet into the dismissing phase
const plainDismissing = () => {
	showPlain('first sheet');
	finishPresent();
	act(() => hideActionSheetRef());
};

const context: { current?: IActionSheetProvider } = {};
const ContextConsumer = () => {
	const actionSheet = useActionSheet();
	useEffect(() => {
		context.current = actionSheet;
	});
	return <View />;
};

describe('ActionSheet ids', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		mockPresent.mockClear();
		mockDismiss.mockClear();
		mockBackHandler = undefined;
		render(
			<ActionSheetProvider>
				<ContextConsumer />
			</ActionSheetProvider>
		);
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	describe('hideActionSheet from the context', () => {
		it('closes a sheet with its id', () => {
			showPlain('call sheet', { id: 'call' });
			finishPresent();
			act(() => context.current?.hideActionSheet('call'));

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('leaves a sheet with an id open on a bare hide', () => {
			showPlain('call sheet', { id: 'call' });
			finishPresent();
			act(() => context.current?.hideActionSheet());

			expect(mockDismiss).not.toHaveBeenCalled();
		});

		it('closes a sheet without an id on a bare hide', () => {
			showPlain('plain sheet');
			finishPresent();
			act(() => context.current?.hideActionSheet());

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});
	});

	describe('id sheet survives foreign hides', () => {
		it.each([[undefined], ['other'], [''], ['CALL'], ['call ']])('while presenting, hide(%p)', id => {
			const onClose = jest.fn();
			showCall({ onClose });
			act(() => hideActionSheetRef(id as any));
			finishPresent();

			expect(mockDismiss).not.toHaveBeenCalled();
			expect(onClose).not.toHaveBeenCalled();
			expect(screen.getByText('call sheet')).toBeOnTheScreen();
		});

		it.each([[undefined], ['other'], [''], ['CALL']])('while presented, hide(%p)', id => {
			showCall();
			finishPresent();
			act(() => hideActionSheetRef(id as any));

			expect(mockDismiss).not.toHaveBeenCalled();
		});

		it('survives many repeated bare hides', () => {
			showCall();
			finishPresent();
			for (let i = 0; i < 20; i++) act(() => hideActionSheetRef());

			expect(mockDismiss).not.toHaveBeenCalled();
		});

		it('queued behind a dismissing sheet, survives hide(other) and still presents', () => {
			plainDismissing();
			showCall();
			act(() => hideActionSheetRef('other'));
			finishDismiss();
			flush();

			expect(screen.getByText('call sheet')).toBeOnTheScreen();
			expect(mockPresent).toHaveBeenCalledTimes(2);
		});

		it('queued and already scheduled (after onDidDismiss, before the timer), survives a bare hide', () => {
			plainDismissing();
			showCall();
			finishDismiss();
			act(() => hideActionSheetRef());
			flush();

			expect(screen.getByText('call sheet')).toBeOnTheScreen();
			expect(mockPresent).toHaveBeenCalledTimes(2);
		});

		it('queued behind a dismissing sheet, does not lose its onClose or present twice on repeated hides', () => {
			const onClose = jest.fn();
			plainDismissing();
			showCall({ onClose });
			act(() => hideActionSheetRef());
			act(() => hideActionSheetRef('x'));
			finishDismiss();
			flush();
			finishPresent();

			expect(mockPresent).toHaveBeenCalledTimes(2);
			expect(mockDismiss).toHaveBeenCalledTimes(1);
			expect(onClose).not.toHaveBeenCalled();
		});

		it('survives a hide arriving between a failed present and the next show', async () => {
			mockPresent.mockRejectedValueOnce(new Error('nope'));
			showPlain();
			await act(async () => {});
			showCall();
			act(() => hideActionSheetRef());

			expect(screen.getByText('call sheet')).toBeOnTheScreen();
			expect(mockDismiss).not.toHaveBeenCalled();
		});

		it('id sheet re-shown over itself (content swap with same id) stays protected', () => {
			showCall();
			finishPresent();
			act(() => showActionSheetRef({ id: 'call', children: <Text>call sheet 2</Text> }));
			act(() => hideActionSheetRef());

			expect(mockDismiss).not.toHaveBeenCalled();
			expect(screen.getByText('call sheet 2')).toBeOnTheScreen();
		});

		it('plain sheet swapped to an id sheet becomes protected', () => {
			showPlain();
			finishPresent();
			showCall();
			act(() => hideActionSheetRef());

			expect(mockDismiss).not.toHaveBeenCalled();
		});

		it('id sheet shown again while it is dismissing (queued) stays protected', () => {
			showCall();
			finishPresent();
			act(() => hideActionSheetRef('call'));
			showCall();
			act(() => hideActionSheetRef());
			finishDismiss();
			flush();

			expect(mockPresent).toHaveBeenCalledTimes(2);
			expect(screen.getByText('call sheet')).toBeOnTheScreen();
		});
	});

	describe('own id / force / handle / back close it', () => {
		it('hide(id) while presenting closes it', () => {
			const onClose = jest.fn();
			showCall({ onClose });
			act(() => hideActionSheetRef('call'));

			expect(mockDismiss).toHaveBeenCalledTimes(1);
			finishPresent();
			finishDismiss();
			expect(onClose).toHaveBeenCalledTimes(1);
		});

		it('hide(id) while queued drops it', () => {
			plainDismissing();
			showCall();
			act(() => hideActionSheetRef('call'));
			finishDismiss();
			flush();

			expect(screen.queryByText('call sheet')).toBeNull();
			expect(mockPresent).toHaveBeenCalledTimes(1);
		});

		it('hide(id) after onDidDismiss but before the scheduled present drops it', () => {
			plainDismissing();
			showCall();
			finishDismiss();
			act(() => hideActionSheetRef('call'));
			flush();

			expect(mockPresent).toHaveBeenCalledTimes(1);
		});

		it('forced hide while presenting closes it', () => {
			showCall();
			act(() => forceHideActionSheetRef());

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('forced hide after onDidDismiss but before the scheduled present drops it', () => {
			plainDismissing();
			showCall();
			finishDismiss();
			act(() => forceHideActionSheetRef());
			flush();

			expect(mockPresent).toHaveBeenCalledTimes(1);
		});

		it('a protected bare hide does not break a later hide(id)', () => {
			showCall();
			finishPresent();
			act(() => hideActionSheetRef());
			act(() => hideActionSheetRef('call'));

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('handle press closes it', () => {
			showCall();
			finishPresent();
			fireEvent.press(screen.getByTestId('action-sheet-handle'));

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('the built-in Cancel item closes it', () => {
			showCall({ options: [{ title: 'Do it', onPress: jest.fn() }], hasCancel: true });
			finishPresent();
			fireEvent.press(screen.getByText('Cancel'));

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('pressing an option item closes it', () => {
			const onPress = jest.fn();
			showCall({ options: [{ title: 'Do it', onPress }] });
			finishPresent();
			fireEvent.press(screen.getByText('Do it'));
			flush();

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('Android back closes it and is consumed', () => {
			showCall();
			finishPresent();
			let consumed: boolean | undefined;
			act(() => {
				consumed = mockBackHandler?.();
			});

			expect(consumed).toBe(true);
			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('Android back closes it while still presenting', () => {
			showCall();
			act(() => {
				mockBackHandler?.();
			});

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});
	});

	describe('plain sheets and content swaps', () => {
		it.each([[undefined], ['call'], ['other'], ['']])('plain sheet presenting closes on hide(%p)', id => {
			showPlain();
			act(() => hideActionSheetRef(id as any));

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it.each([[undefined], ['call'], ['other']])('plain sheet queued is dropped by hide(%p)', id => {
			plainDismissing();
			showPlain('queued sheet');
			act(() => hideActionSheetRef(id as any));
			finishDismiss();
			flush();

			expect(screen.queryByText('queued sheet')).toBeNull();
			expect(mockPresent).toHaveBeenCalledTimes(1);
		});

		it('id sheet swapped to a plain sheet while presented: bare hide closes it', () => {
			showCall();
			finishPresent();
			showPlain('swapped');
			act(() => hideActionSheetRef());

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('id sheet swapped to a plain sheet while presenting: bare hide closes it', () => {
			showCall();
			showPlain('swapped');
			act(() => hideActionSheetRef());

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('id sheet swapped to a plain sheet: hide(other) closes it', () => {
			showCall();
			finishPresent();
			showPlain('swapped');
			act(() => hideActionSheetRef('other'));

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('id sheet swapped to another id: bare hide and hide(old id) leave it open, its own id closes it', () => {
			showCall();
			finishPresent();
			act(() => showActionSheetRef({ id: 'b', children: <Text>b sheet</Text> }));
			act(() => hideActionSheetRef());
			act(() => hideActionSheetRef('call'));

			expect(mockDismiss).not.toHaveBeenCalled();

			act(() => hideActionSheetRef('b'));
			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('queued id sheet replaced by a queued plain sheet: bare hide drops the queue', () => {
			plainDismissing();
			showCall();
			showPlain('queued plain');
			act(() => hideActionSheetRef());
			finishDismiss();
			flush();

			expect(mockPresent).toHaveBeenCalledTimes(1);
		});

		it('id sheet closed by id then a plain sheet shown after dismissal closes on bare hide while presenting', () => {
			showCall();
			finishPresent();
			act(() => hideActionSheetRef('call'));
			finishDismiss();
			showPlain('next');
			act(() => hideActionSheetRef());

			expect(mockDismiss).toHaveBeenCalledTimes(2);
		});

		it('plain sheet queued behind a dismissing id sheet is dropped by a bare hide', () => {
			showCall();
			finishPresent();
			act(() => hideActionSheetRef('call'));
			showPlain('queued plain');
			act(() => hideActionSheetRef());
			finishDismiss();
			flush();

			expect(screen.queryByText('queued plain')).toBeNull();
			expect(mockPresent).toHaveBeenCalledTimes(1);
		});

		it('plain sheet queued behind a forced-dismissing id sheet is dropped by a bare hide', () => {
			showCall();
			finishPresent();
			act(() => forceHideActionSheetRef());
			showPlain('queued plain');
			act(() => hideActionSheetRef());
			finishDismiss();
			flush();

			expect(mockPresent).toHaveBeenCalledTimes(1);
		});

		it('a failed present of an id sheet does not protect the next plain sheet', async () => {
			mockPresent.mockRejectedValueOnce(new Error('nope'));
			showCall();
			await act(async () => {});
			showPlain('next');
			act(() => hideActionSheetRef());

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});
	});
});
