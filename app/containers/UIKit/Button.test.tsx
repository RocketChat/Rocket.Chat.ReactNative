import { fireEvent, render } from '@testing-library/react-native';

import UIKitButton from './Button';

const onPressMock = jest.fn();

const testProps = {
	title: 'Press me!',
	onPress: onPressMock
};

describe('UIKitButtonTests', () => {
	beforeEach(() => {
		onPressMock.mockClear();
	});

	test('title not visible while loading', () => {
		const { queryByText } = render(<UIKitButton {...testProps} loading />);
		const buttonTitle = queryByText(testProps.title);
		expect(buttonTitle).toBeNull();
	});

	test('onPress is not triggered while loading', () => {
		const { getByLabelText } = render(<UIKitButton {...testProps} loading />);
		const button = getByLabelText(testProps.title);
		fireEvent.press(button);
		expect(onPressMock).not.toHaveBeenCalled();
	});
});
