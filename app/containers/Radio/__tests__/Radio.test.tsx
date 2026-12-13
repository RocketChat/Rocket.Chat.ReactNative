import { render, screen } from '@testing-library/react-native';
import { getContrast } from 'color2k';

import Radio from '..';
import { colors, darkThemes, lightThemes } from '~/lib/constants/colors';
import { ThemeContext } from '~/theme';

it.each([...lightThemes, ...darkThemes])('keeps the checked radio visible in $id', ({ id }) => {
	render(
		<ThemeContext.Provider value={{ theme: id, colors: colors[id] }}>
			<Radio check />
		</ThemeContext.Provider>
	);

	const radio = screen.UNSAFE_getByProps({ name: 'radio-checked' });
	expect(getContrast(radio.props.color, colors[id].surfaceLight)).toBeGreaterThanOrEqual(3);
});
