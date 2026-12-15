import { render, screen } from '@testing-library/react-native';
import { getContrast } from 'color2k';
import { Switch as RNSwitch } from 'react-native';

import Switch from '..';
import { colors } from '~/lib/constants/colors';
import { ThemeContext } from '~/theme';

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({ isIOS: false }));

it('contrasts the Android thumb with its active track and preserves custom thumb colors', () => {
	render(
		<ThemeContext.Provider value={{ theme: 'grove-dark', colors: colors['grove-dark'] }}>
			<Switch value />
			<Switch value={false} />
			<Switch value thumbColor='#112233' />
		</ThemeContext.Provider>
	);

	const [active, inactive, custom] = screen.UNSAFE_getAllByType(RNSwitch);
	expect(getContrast(active.props.thumbColor, active.props.trackColor.true)).toBeGreaterThanOrEqual(3);
	expect(inactive.props.thumbColor).toBe(colors['grove-dark'].fontPureWhite);
	expect(custom.props.thumbColor).toBe('#112233');
});
