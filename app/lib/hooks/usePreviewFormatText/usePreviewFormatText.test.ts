import { renderHook } from '@testing-library/react-native';

import { mockedStore } from '~/reducers/mockedStore';
import { setUser } from '~/actions/login';
import { initStore } from '~/lib/store/auxStore';
import usePreviewFormatText from './index';

jest.mock('../useAppSelector', () => ({
	useAppSelector: (selector: (state: ReturnType<typeof mockedStore.getState>) => unknown) => selector(mockedStore.getState())
}));

initStore(mockedStore);

const initialMockedStoreState = () => {
	mockedStore.dispatch(
		setUser({
			settings: {
				preferences: {
					convertAsciiEmoji: true
				}
			}
		})
	);
};

initialMockedStoreState();

const renderPreviewFormatText = (msg: string) => {
	const { result } = renderHook(() => usePreviewFormatText(msg));
	return result.current;
};

describe('Format preview message', () => {
	test('Format <http://link|Text> to be Text', () => {
		const formattedText = renderPreviewFormatText('<http://link|Text>');
		expect(formattedText).toBe('Text');
	});
	test('Format "[ ](https://open.rocket.chat/) Test" to be Test', () => {
		const formattedText = renderPreviewFormatText('[ ](https://open.rocket.chat/) Test');
		expect(formattedText).toEqual('Test');
	});
	test('Format "[Open](https://open.rocket.chat/) Test" to be Test', () => {
		const formattedText = renderPreviewFormatText('[Open](https://open.rocket.chat/) Test');
		expect(formattedText).toBe('Open Test');
	});
	test('Format a quote message as last message "You: [ ](https://open.rocket.chat/group/channel?msg=nrTDSw96IhtF3iN4K) \nTest"', () => {
		const formattedText = renderPreviewFormatText(
			'You: [ ](https://open.rocket.chat/group/channel?msg=nrTDSw96IhtF3iN4K) \nTest'
		);
		expect(formattedText).toBe('You: Test');
	});
});

describe('convertAsciiEmoji = true', () => {
	beforeAll(() => {
		mockedStore.dispatch(
			setUser({
				settings: {
					preferences: {
						convertAsciiEmoji: true
					}
				}
			})
		);
	});

	test('Format unicode :)', () => {
		const formattedText = renderPreviewFormatText(':)');
		expect(formattedText).toBe('🙂');
	});
});

describe('convertAsciiEmoji = false', () => {
	beforeAll(() => {
		mockedStore.dispatch(
			setUser({
				settings: {
					preferences: {
						convertAsciiEmoji: false
					}
				}
			})
		);
	});

	test('Keep unicode :)', () => {
		const formattedText = renderPreviewFormatText(':)');
		expect(formattedText).toBe(':)');
	});
});
