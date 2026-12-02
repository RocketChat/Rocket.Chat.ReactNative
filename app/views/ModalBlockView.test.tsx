import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { InsetScrollView } from './ModalBlockView';

jest.mock('react-native-safe-area-context', () => ({
	...jest.requireActual('react-native-safe-area-context'),
	useSafeAreaInsets: jest.fn()
}));

const keyboardVisible = (isVisible: boolean) =>
	(useKeyboardState as jest.Mock).mockImplementation(selector => selector({ isVisible }));

const contentPaddingBottom = () => {
	const scrollView = screen.getByTestId('inset-scroll-view');
	const style = [scrollView.props.contentContainerStyle].flat(Infinity);
	return Object.assign({}, ...style).paddingBottom;
};

describe('InsetScrollView', () => {
	beforeEach(() => {
		(useSafeAreaInsets as jest.Mock).mockReturnValue({ top: 0, right: 0, bottom: 34, left: 0 });
	});

	it('pads the content above the home indicator while the keyboard is hidden', () => {
		keyboardVisible(false);
		render(
			<InsetScrollView>
				<Text>content</Text>
			</InsetScrollView>
		);
		expect(contentPaddingBottom()).toBe(16 + 34);
	});

	it('drops the home indicator inset while the keyboard is open', () => {
		keyboardVisible(true);
		render(
			<InsetScrollView>
				<Text>content</Text>
			</InsetScrollView>
		);
		expect(contentPaddingBottom()).toBe(16);
	});
});
