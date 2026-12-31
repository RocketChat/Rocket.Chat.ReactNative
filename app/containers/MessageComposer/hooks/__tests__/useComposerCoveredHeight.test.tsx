import { type ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useComposerCoveredHeight } from '../useComposerCoveredHeight';
import { ComposerProvider, useComposerStoreApi } from '../../ComposerStore';

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	...jest.requireActual('~/lib/methods/helpers/deviceInfo'),
	hasLiquidGlass: true
}));

const RESTING_BOTTOM = 20;

const wrapper = ({ children }: { children: ReactNode }) => (
	<ComposerProvider roomTitle='room' rid='rid'>
		{children}
	</ComposerProvider>
);

const renderCoveredHeight = () =>
	renderHook(() => ({ coveredHeight: useComposerCoveredHeight(), store: useComposerStoreApi() }), { wrapper }).result;

describe('useComposerCoveredHeight', () => {
	beforeEach(() => {
		jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 0, right: 0, left: 0, bottom: 34 });
	});

	it('covers nothing before the floating composer is measured', () => {
		expect(renderCoveredHeight().current.coveredHeight).toBe(0);
	});

	it('covers the composer without its toolbar, plus the space under the composer', () => {
		const result = renderCoveredHeight();

		act(() => {
			result.current.store.getState().updateFloatingComposerHeight(112);
			result.current.store.getState().updateFloatingToolbarHeight(48);
		});

		expect(result.current.coveredHeight).toBe(64 + RESTING_BOTTOM);
	});
});
