import { act, render, screen } from '@testing-library/react-native';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import { Text, View } from 'react-native';

import { ActionSheetProvider, forceHideActionSheetRef, hideActionSheetRef, showActionSheetRef } from '../Provider';

const mockPresent = jest.fn((): Promise<void> => Promise.resolve());
const mockDismiss = jest.fn(() => Promise.resolve());

jest.mock('@lodev09/react-native-true-sheet', () => {
	const { forwardRef, useImperativeHandle } = require('react');
	const { View: MockView } = require('react-native');
	const MockTrueSheet = forwardRef(({ children }: { children: unknown }, ref: unknown) => {
		useImperativeHandle(ref, () => ({ present: mockPresent, dismiss: mockDismiss }));
		return <MockView>{children}</MockView>;
	});
	MockTrueSheet.displayName = 'TrueSheet';
	return { __esModule: true, TrueSheet: MockTrueSheet };
});

const finishPresent = () => act(() => screen.UNSAFE_getByType(TrueSheet).props.onDidPresent());
const finishDismiss = () => act(() => screen.UNSAFE_getByType(TrueSheet).props.onDidDismiss());

describe('ActionSheet', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		mockPresent.mockClear();
		mockDismiss.mockClear();
		render(
			<ActionSheetProvider>
				<View />
			</ActionSheetProvider>
		);
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('shows a sheet requested while the previous one is dismissing after the dismissal finishes', () => {
		const onFirstClose = jest.fn();
		const onSecondClose = jest.fn();
		act(() => showActionSheetRef({ children: <Text>first sheet</Text>, onClose: onFirstClose }));
		finishPresent();
		act(() => hideActionSheetRef());
		act(() => showActionSheetRef({ children: <Text>second sheet</Text>, onClose: onSecondClose }));

		expect(screen.getByText('first sheet')).toBeOnTheScreen();
		expect(screen.queryByText('second sheet')).toBeNull();

		finishDismiss();
		act(() => jest.runAllTimers());

		expect(onFirstClose).toHaveBeenCalledTimes(1);
		expect(onSecondClose).not.toHaveBeenCalled();
		expect(screen.getByText('second sheet')).toBeOnTheScreen();
	});

	it('shows a sheet right away once the previous one has been dismissed', () => {
		act(() => showActionSheetRef({ children: <Text>first sheet</Text> }));
		finishPresent();
		act(() => hideActionSheetRef());
		finishDismiss();
		act(() => showActionSheetRef({ children: <Text>second sheet</Text> }));

		expect(screen.getByText('second sheet')).toBeOnTheScreen();
	});

	it('keeps a newer request when an older queued presentation has not fired', () => {
		act(() => showActionSheetRef({ children: <Text>first sheet</Text> }));
		finishPresent();
		act(() => hideActionSheetRef());
		act(() => showActionSheetRef({ children: <Text>queued sheet</Text> }));
		finishDismiss();
		act(() => showActionSheetRef({ children: <Text>newest sheet</Text> }));
		act(() => jest.runAllTimers());

		expect(screen.getByText('newest sheet')).toBeOnTheScreen();
		expect(screen.queryByText('queued sheet')).toBeNull();
		expect(mockPresent).toHaveBeenCalledTimes(2);
	});

	it('lets an onClose request supersede a queued sheet', () => {
		act(() =>
			showActionSheetRef({
				children: <Text>first sheet</Text>,
				onClose: () => showActionSheetRef({ children: <Text>newest sheet</Text> })
			})
		);
		finishPresent();
		act(() => hideActionSheetRef());
		act(() => showActionSheetRef({ children: <Text>queued sheet</Text> }));
		finishDismiss();
		act(() => jest.runAllTimers());

		expect(screen.getByText('newest sheet')).toBeOnTheScreen();
		expect(mockPresent).toHaveBeenCalledTimes(2);
	});

	it('cancels a queued presentation hidden after dismissal', () => {
		act(() => showActionSheetRef({ children: <Text>first sheet</Text> }));
		finishPresent();
		act(() => hideActionSheetRef());
		act(() => showActionSheetRef({ children: <Text>queued sheet</Text> }));
		finishDismiss();
		act(() => hideActionSheetRef());
		act(() => jest.runAllTimers());

		expect(mockPresent).toHaveBeenCalledTimes(1);
	});

	it('dismisses a sheet hidden before it finished presenting right away and again once the presentation ends', () => {
		act(() => showActionSheetRef({ children: <Text>first sheet</Text> }));
		act(() => hideActionSheetRef());
		act(() => showActionSheetRef({ children: <Text>second sheet</Text> }));

		expect(mockDismiss).toHaveBeenCalledTimes(1);

		finishPresent();

		expect(mockDismiss).toHaveBeenCalledTimes(2);

		finishDismiss();
		act(() => jest.runAllTimers());

		expect(screen.getByText('second sheet')).toBeOnTheScreen();
	});

	it('closes a sheet whose presentation never reports finishing', () => {
		const onClose = jest.fn();
		act(() => showActionSheetRef({ children: <Text>first sheet</Text>, onClose }));
		act(() => hideActionSheetRef());

		expect(mockDismiss).toHaveBeenCalledTimes(1);

		finishDismiss();
		act(() => showActionSheetRef({ children: <Text>second sheet</Text> }));

		expect(onClose).toHaveBeenCalledTimes(1);
		expect(screen.getByText('second sheet')).toBeOnTheScreen();
		expect(mockPresent).toHaveBeenCalledTimes(2);
	});

	it('dismisses a sheet whose presentation finishes after it was dismissed', () => {
		act(() => showActionSheetRef({ children: <Text>first sheet</Text> }));
		act(() => hideActionSheetRef());
		finishDismiss();
		finishPresent();

		expect(mockDismiss).toHaveBeenCalledTimes(2);
	});

	it('drops a queued sheet when hide is called again during the dismissal', () => {
		act(() => showActionSheetRef({ children: <Text>first sheet</Text> }));
		finishPresent();
		act(() => hideActionSheetRef());
		act(() => showActionSheetRef({ children: <Text>second sheet</Text> }));
		act(() => hideActionSheetRef());
		finishDismiss();
		act(() => jest.runAllTimers());

		expect(mockDismiss).toHaveBeenCalledTimes(1);
		expect(mockPresent).toHaveBeenCalledTimes(1);
		expect(screen.queryByText('second sheet')).toBeNull();
	});

	it('cancels the scheduled presentation of a queued sheet on unmount', () => {
		act(() => showActionSheetRef({ children: <Text>first sheet</Text> }));
		finishPresent();
		act(() => hideActionSheetRef());
		act(() => showActionSheetRef({ children: <Text>second sheet</Text> }));
		finishDismiss();
		screen.unmount();

		expect(jest.getTimerCount()).toBe(0);
	});

	it('recovers when the sheet fails to present', async () => {
		const onClose = jest.fn();
		mockPresent.mockRejectedValueOnce(new Error('present failed'));
		act(() => showActionSheetRef({ children: <Text>first sheet</Text>, onClose }));
		await act(async () => {});
		act(() => hideActionSheetRef());
		act(() => showActionSheetRef({ children: <Text>second sheet</Text> }));

		expect(screen.getByText('second sheet')).toBeOnTheScreen();
		expect(onClose).toHaveBeenCalledTimes(1);
	});
	describe('sheets with an id', () => {
		it('stay open on a bare hide', () => {
			act(() => showActionSheetRef({ id: 'call', children: <Text>call sheet</Text> }));
			finishPresent();
			act(() => hideActionSheetRef());

			expect(mockDismiss).not.toHaveBeenCalled();
		});

		it('stay open on a hide with another id', () => {
			act(() => showActionSheetRef({ id: 'call', children: <Text>call sheet</Text> }));
			finishPresent();
			act(() => hideActionSheetRef('other'));

			expect(mockDismiss).not.toHaveBeenCalled();
		});

		it('close on a hide with their id', () => {
			act(() => showActionSheetRef({ id: 'call', children: <Text>call sheet</Text> }));
			finishPresent();
			act(() => hideActionSheetRef('call'));

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('stay queued on a bare hide while the previous sheet is dismissing', () => {
			act(() => showActionSheetRef({ children: <Text>first sheet</Text> }));
			finishPresent();
			act(() => hideActionSheetRef());
			act(() => showActionSheetRef({ id: 'call', children: <Text>call sheet</Text> }));
			act(() => hideActionSheetRef());
			finishDismiss();
			act(() => jest.runAllTimers());

			expect(screen.getByText('call sheet')).toBeOnTheScreen();
		});

		it('do not protect the next sheet without an id', () => {
			act(() => showActionSheetRef({ id: 'call', children: <Text>call sheet</Text> }));
			finishPresent();
			act(() => hideActionSheetRef('call'));
			finishDismiss();
			act(() => showActionSheetRef({ children: <Text>plain sheet</Text> }));
			finishPresent();
			act(() => hideActionSheetRef());

			expect(mockDismiss).toHaveBeenCalledTimes(2);
		});

		it('close on a forced hide', () => {
			act(() => showActionSheetRef({ id: 'call', children: <Text>call sheet</Text> }));
			finishPresent();
			act(() => forceHideActionSheetRef());

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});

		it('drop a queued presentation on a forced hide', () => {
			act(() => showActionSheetRef({ children: <Text>first sheet</Text> }));
			finishPresent();
			act(() => hideActionSheetRef());
			act(() => showActionSheetRef({ id: 'call', children: <Text>call sheet</Text> }));
			act(() => forceHideActionSheetRef());
			finishDismiss();
			act(() => jest.runAllTimers());

			expect(screen.queryByText('call sheet')).toBeNull();
		});

		it('let a hide with an id close a sheet without one', () => {
			act(() => showActionSheetRef({ children: <Text>plain sheet</Text> }));
			finishPresent();
			act(() => hideActionSheetRef('call'));

			expect(mockDismiss).toHaveBeenCalledTimes(1);
		});
	});
});
