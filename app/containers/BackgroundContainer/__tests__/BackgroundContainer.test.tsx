import { render, screen } from '@testing-library/react-native';
import { Image } from 'react-native';

import BackgroundContainer from '..';
import { colors } from '~/lib/constants/colors';
import { ThemeContext } from '~/theme';
import { RoomBackground } from '~/views/RoomView/components/RoomBackground';

it.each([
	['dark', 'message_empty_black'],
	['ocean-light', 'message_empty_light'],
	['iris-dark', 'message_empty_black']
] as const)('uses bundled backgrounds for %s', (theme, uri) => {
	render(
		<ThemeContext.Provider value={{ theme, colors: colors[theme] }}>
			<BackgroundContainer />
			<RoomBackground />
		</ThemeContext.Provider>
	);

	expect(screen.UNSAFE_getAllByType(Image).map(image => image.props.source)).toEqual([{ uri }, { uri }]);
});
