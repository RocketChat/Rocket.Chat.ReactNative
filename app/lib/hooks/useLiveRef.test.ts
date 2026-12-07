import { renderHook } from '@testing-library/react-native';

import { useLiveRef } from './useLiveRef';

describe('useLiveRef', () => {
	it('refreshes ref.current to the latest value on rerender', () => {
		const { result, rerender } = renderHook(({ value }: { value: number }) => useLiveRef(value), { initialProps: { value: 1 } });

		rerender({ value: 2 });

		expect(result.current.current).toBe(2);
	});
});
