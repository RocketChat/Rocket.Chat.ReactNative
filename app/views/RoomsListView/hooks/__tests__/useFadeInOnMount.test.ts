import { renderHook } from '@testing-library/react-native';

import { type IMountFade, useFadeInOnMount } from '../useFadeInOnMount';

const spring = { stiffness: 520, damping: 45.6, mass: 1 };

describe('useFadeInOnMount', () => {
	it('leaves a view mounted outside a toggle unstyled', () => {
		const { result } = renderHook(() => useFadeInOnMount({ fadesOnMount: () => false, spring }));

		expect(result.current).toBeUndefined();
	});

	it('mounts a view inside a toggle transparent, fading in to fully opaque', () => {
		const { result } = renderHook(() => useFadeInOnMount({ fadesOnMount: () => true, spring }));

		expect(result.current).toMatchObject({
			opacity: 0,
			animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
			animationFillMode: 'forwards'
		});
	});

	it('decides once on mount, so a toggle starting later does not fade a mounted view', () => {
		let fadeIn: IMountFade = { fadesOnMount: () => false, spring };
		const { result, rerender } = renderHook(() => useFadeInOnMount(fadeIn));

		fadeIn = { fadesOnMount: () => true, spring };
		rerender({});

		expect(result.current).toBeUndefined();
	});

	it('keeps the same animation across renders, so a running fade is never restarted', () => {
		const { result, rerender } = renderHook(() => useFadeInOnMount({ fadesOnMount: () => true, spring }));
		const firstStyle = result.current;

		rerender({});

		expect(result.current).toBe(firstStyle);
	});
});
