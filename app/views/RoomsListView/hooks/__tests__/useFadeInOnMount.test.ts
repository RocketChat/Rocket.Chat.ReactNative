import { renderHook } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';

import { type IMountFade, useFadeInOnMount } from '../useFadeInOnMount';

const spring = { stiffness: 520, damping: 45.6, mass: 1 };
const SPRINGING = 'springing';

const opacityOf = (style: unknown) => (style as () => { opacity: unknown })().opacity;

describe('useFadeInOnMount', () => {
	let withSpring: jest.SpyInstance;

	beforeEach(() => {
		withSpring = jest.spyOn(Reanimated, 'withSpring').mockReturnValue(SPRINGING as never);
	});

	afterEach(() => withSpring.mockRestore());

	it('renders a view mounted outside a toggle fully opaque, without a spring', () => {
		const { result } = renderHook(() => useFadeInOnMount({ fadesOnMount: () => false, spring }));

		expect(opacityOf(result.current)).toBe(1);
	});

	it('springs a view mounted inside a toggle to fully opaque', () => {
		const { result } = renderHook(() => useFadeInOnMount({ fadesOnMount: () => true, spring }));

		expect(withSpring).toHaveBeenCalledWith(1, spring);
		expect(opacityOf(result.current)).toBe(SPRINGING);
	});

	it('decides once on mount, so a toggle starting later does not fade a mounted view', () => {
		let fadeIn: IMountFade = { fadesOnMount: () => false, spring };
		const { result, rerender } = renderHook(() => useFadeInOnMount(fadeIn));

		fadeIn = { fadesOnMount: () => true, spring };
		rerender({});

		expect(opacityOf(result.current)).toBe(1);
	});
});
