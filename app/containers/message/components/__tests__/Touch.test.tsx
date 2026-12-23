import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { themes } from '~/lib/constants/colors';
import Touch from '../Touchable/Touch';

const renderTouch = (background?: 'editing' | 'highlighted') =>
	render(
		<Touch testID='message-touch' background={background}>
			<Text>Message</Text>
		</Touch>
	);

it('paints an edited message with the warning background', () => {
	renderTouch('editing');
	expect(screen.getByTestId('message-touch')).toHaveStyle({ backgroundColor: themes.light.statusBackgroundWarning2 });
});

it('paints a highlighted message with the neutral surface', () => {
	renderTouch('highlighted');
	expect(screen.getByTestId('message-touch')).toHaveStyle({ backgroundColor: themes.light.surfaceNeutral });
});

it('leaves a plain message unpainted', () => {
	renderTouch();
	expect(screen.getByTestId('message-touch')).not.toHaveStyle({ backgroundColor: themes.light.surfaceNeutral });
	expect(screen.getByTestId('message-touch')).not.toHaveStyle({ backgroundColor: themes.light.statusBackgroundWarning2 });
});
