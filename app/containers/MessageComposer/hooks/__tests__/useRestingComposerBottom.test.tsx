import { type ReactNode } from 'react';
import { renderHook } from '@testing-library/react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRestingComposerBottom } from '../useRestingComposerBottom';
import { ComposerProvider } from '../../ComposerStore';

let mockHasLiquidGlass = true;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperties(
		{ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') },
		{ hasLiquidGlass: { get: () => mockHasLiquidGlass, configurable: true } }
	)
);

const HOME_INDICATOR_INSET = 34;

const restingBottom = ({ sharing = false } = {}) => {
	const wrapper = ({ children }: { children: ReactNode }) => (
		<ComposerProvider roomTitle='room' rid='rid' sharing={sharing}>
			{children}
		</ComposerProvider>
	);
	return renderHook(() => useRestingComposerBottom(), { wrapper }).result.current;
};

describe('useRestingComposerBottom', () => {
	beforeEach(() => {
		mockHasLiquidGlass = true;
		jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 0, right: 0, left: 0, bottom: HOME_INDICATOR_INSET });
	});

	it('rests the floating composer partly into the home indicator area', () => {
		expect(restingBottom()).toBe(20);
	});

	it('rests the share view composer on the safe area', () => {
		expect(restingBottom({ sharing: true })).toBe(HOME_INDICATOR_INSET);
	});

	it('rests the composer on the safe area without Liquid Glass', () => {
		mockHasLiquidGlass = false;
		expect(restingBottom()).toBe(HOME_INDICATOR_INSET);
	});
});
