import { renderHook } from '@testing-library/react-native';

import { useMessageAccessibilityActions } from '../useMessageAccessibilityActions';

describe('useMessageAccessibilityActions', () => {
	it('returns undefined when disabled', () => {
		const { result } = renderHook(() => useMessageAccessibilityActions(true));
		expect(result.current).toBeUndefined();
	});
});
