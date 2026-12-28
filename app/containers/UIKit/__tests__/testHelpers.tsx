import { useSyncExternalStore, type ReactElement } from 'react';
import { AppState, View } from 'react-native';
import { DateTimePickerAndroid, type AndroidNativeProps } from '@react-native-community/datetimepicker';
import { act, render, type RenderOptions } from '@testing-library/react-native';

let sheet: ReactElement | null = null;
const listeners = new Set<() => void>();

const setSheet = (next: ReactElement | null) => {
	sheet = next;
	listeners.forEach(listener => listener());
};

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const mockActionSheetProvider = {
	useActionSheet: () => ({
		showActionSheet: ({ children }: { children?: ReactElement | null }) => setSheet(children ?? null),
		hideActionSheet: () => setSheet(null)
	})
};

const ActionSheetHost = () => useSyncExternalStore(subscribe, () => sheet);

export const renderWithActionSheet = (ui: ReactElement, options?: RenderOptions) => {
	setSheet(null);
	const view = render(
		<View>
			{ui}
			<ActionSheetHost />
		</View>,
		options
	);
	return {
		...view,
		rerender: (next: ReactElement) =>
			view.rerender(
				<View>
					{next}
					<ActionSheetHost />
				</View>
			)
	};
};

export const mockAndroidDialog = () => {
	AppState.currentState = 'active';
	const open = jest.spyOn(DateTimePickerAndroid, 'open').mockImplementation(() => undefined);
	const dismiss = jest.spyOn(DateTimePickerAndroid, 'dismiss').mockImplementation(() => Promise.resolve(true));
	open.mockClear();
	dismiss.mockClear();
	const props = (): AndroidNativeProps => {
		const last = open.mock.calls.at(-1);
		if (!last) {
			throw new Error('the Android dialog was not opened');
		}
		return last[0];
	};
	const set = (date: Date) =>
		act(async () => {
			props().onValueChange?.({ nativeEvent: { timestamp: date.getTime(), utcOffset: 0 } }, date);
		});
	const cancel = () =>
		act(async () => {
			props().onDismiss?.();
		});
	return {
		open,
		dismiss,
		props,
		set,
		cancel
	};
};
