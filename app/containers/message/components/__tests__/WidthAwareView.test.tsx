import { useContext } from 'react';
import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { WidthAwareContext, WidthAwareView } from '../WidthAwareView';

const MeasuredWidth = () => <Text testID='measured-width'>{useContext(WidthAwareContext)}</Text>;

const renderMeasured = () =>
	render(
		<WidthAwareView>
			<MeasuredWidth />
		</WidthAwareView>
	);

describe('WidthAwareView', () => {
	it('follows later layout changes', () => {
		renderMeasured();
		expect(screen.getByTestId('measured-width')).toHaveTextContent('0');

		fireEvent(screen.getByTestId('measured-width').parent!, 'layout', { nativeEvent: { layout: { width: 280.2 } } });

		expect(screen.getByTestId('measured-width')).toHaveTextContent('280');
	});

	it('does not share a width between views', () => {
		renderMeasured();
		fireEvent(screen.getByTestId('measured-width').parent!, 'layout', { nativeEvent: { layout: { width: 320 } } });
		screen.unmount();

		renderMeasured();

		expect(screen.getByTestId('measured-width')).toHaveTextContent('0');
	});
});
