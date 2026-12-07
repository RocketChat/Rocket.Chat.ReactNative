import { useContext } from 'react';
import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { WidthAwareContext, WidthAwareView } from '../WidthAwareView';

const MeasuredWidth = ({ testID }: { testID: string }) => <Text testID={testID}>{useContext(WidthAwareContext)}</Text>;

const renderMeasured = (testID: string) =>
	render(
		<WidthAwareView>
			<MeasuredWidth testID={testID} />
		</WidthAwareView>
	);

describe('WidthAwareView', () => {
	it('starts a new message at the width the last message measured', () => {
		renderMeasured('first');
		expect(screen.getByTestId('first')).toHaveTextContent('0');

		fireEvent(screen.getByTestId('first').parent!, 'layout', { nativeEvent: { layout: { width: 320.7 } } });
		expect(screen.getByTestId('first')).toHaveTextContent('320');

		renderMeasured('second');
		expect(screen.getByTestId('second')).toHaveTextContent('320');
	});
});
