import { useSyncExternalStore, type ReactElement } from 'react';
import { render, type RenderOptions } from '@testing-library/react-native';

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
	hideActionSheetRef: () => setSheet(null),
	useActionSheet: () => ({
		showActionSheet: ({ children }: { children?: ReactElement | null }) => setSheet(children ?? null),
		hideActionSheet: () => setSheet(null)
	})
};

const ActionSheetHost = () => useSyncExternalStore(subscribe, () => sheet);

export const renderWithActionSheet = (ui: ReactElement, options?: RenderOptions) => {
	setSheet(null);
	const view = render(
		<>
			{ui}
			<ActionSheetHost />
		</>,
		options
	);
	return {
		...view,
		rerender: (next: ReactElement) =>
			view.rerender(
				<>
					{next}
					<ActionSheetHost />
				</>
			)
	};
};
