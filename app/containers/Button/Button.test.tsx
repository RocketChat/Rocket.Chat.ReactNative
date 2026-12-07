import { View } from 'react-native';
import { render } from '@testing-library/react-native';

import Button from '.';

const onPressMock = jest.fn();

const testProps = {
	title: 'Press me!',
	type: 'primary' as const,
	onPress: onPressMock,
	testID: 'testButton',
	initialText: 'Initial text',
	textAfterPress: 'Button pressed!'
};

const TestButton = ({ loading = false, disabled = false }) => (
	<View>
		<Button
			title={testProps.title}
			type={testProps.type}
			onPress={testProps.onPress}
			testID={testProps.testID}
			accessibilityLabel={testProps.title}
			disabled={disabled}
			loading={loading}
		/>
	</View>
);

describe('ButtonTests', () => {
	beforeEach(() => {
		onPressMock.mockClear();
	});

	test('title not visible while loading', async () => {
		const { queryByText } = render(<TestButton loading={true} />);
		const ButtonTitle = await queryByText(testProps.title);
		expect(ButtonTitle).toBeNull();
	});

	test('disabled button is in disabled state', async () => {
		const { findByTestId } = render(<TestButton disabled={true} />);
		const button = await findByTestId(testProps.testID);
		expect(button).toBeDisabled();
	});
});
