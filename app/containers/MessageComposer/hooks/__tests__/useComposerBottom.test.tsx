import { type ReactNode } from 'react';
import { renderHook } from '@testing-library/react-native';
import { makeMutable } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useComposerBottom } from '../useComposerBottom';
import { ComposerProvider } from '../../ComposerStore';

let mockHasLiquidGlass = true;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperties(
		{ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') },
		{ hasLiquidGlass: { get: () => mockHasLiquidGlass, configurable: true } }
	)
);

const HOME_INDICATOR_INSET = 34;

const composerBottomFor = (keyboard: number, { sharing = false } = {}) => {
	const wrapper = ({ children }: { children: ReactNode }) => (
		<ComposerProvider roomTitle='room' rid='rid' sharing={sharing}>
			{children}
		</ComposerProvider>
	);
	const { result } = renderHook(() => useComposerBottom(makeMutable(keyboard)), { wrapper });
	return { composerBottom: result.current.composerBottom.value, resting: result.current.restingComposerBottom };
};

describe('useComposerBottom', () => {
	beforeEach(() => {
		mockHasLiquidGlass = true;
		jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 0, right: 0, left: 0, bottom: HOME_INDICATOR_INSET });
	});

	it('rests the floating composer partly into the home indicator area', () => {
		expect(composerBottomFor(HOME_INDICATOR_INSET)).toEqual({ composerBottom: 20, resting: 20 });
	});

	it('sits the floating composer right on top of an open keyboard', () => {
		expect(composerBottomFor(336).composerBottom).toBe(336);
	});

	it('keeps the share view composer on the safe area', () => {
		expect(composerBottomFor(HOME_INDICATOR_INSET, { sharing: true })).toEqual({
			composerBottom: HOME_INDICATOR_INSET,
			resting: HOME_INDICATOR_INSET
		});
	});
});
