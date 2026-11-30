import { renderHook } from '@testing-library/react-native';

import { haptics } from '~/lib/methods/helpers/haptics';
import { setReaction } from '~/lib/services/restApi';
import { createMessageActionStore } from '~/containers/message/stores/MessageActionStore';
import { useReactionActions } from '../useReactionActions';

jest.mock('~/lib/methods/helpers/haptics');
jest.mock('~/lib/services/restApi', () => ({
	setReaction: jest.fn(() => Promise.resolve())
}));
jest.mock('~/lib/methods/helpers/review', () => ({
	Review: { pushPositiveEvent: jest.fn() }
}));

describe('useReactionActions', () => {
	it('taps lightly once for a reaction, whichever surface it came from', async () => {
		const hideActionSheet = jest.fn();
		const { result } = renderHook(() => useReactionActions({ messageActionStore: createMessageActionStore(), hideActionSheet }));

		await result.current.onReactionPress(':thumbsup:', 'message-1');

		expect(haptics.impact).toHaveBeenCalledTimes(1);
		expect(haptics.impact).toHaveBeenCalledWith('light');
		expect(setReaction).toHaveBeenCalledWith(':thumbsup:', 'message-1');
		expect(hideActionSheet).toHaveBeenCalledTimes(1);
	});
});
