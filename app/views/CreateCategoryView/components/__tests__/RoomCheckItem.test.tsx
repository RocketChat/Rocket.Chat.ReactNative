import { render, screen } from '@testing-library/react-native';
import { getContrast } from 'color2k';

import RoomCheckItem from '../RoomCheckItem';
import { SubscriptionType } from '~/definitions/ISubscription';
import { colors, darkThemes, lightThemes } from '~/lib/constants/colors';
import { ThemeContext } from '~/theme';

jest.mock('~/containers/Avatar', () => () => null);

const room = { rid: 'general', title: 'general', avatar: 'general', t: SubscriptionType.CHANNEL };

it.each([...lightThemes, ...darkThemes])('keeps the selected room checkbox visible in $id', ({ id }) => {
	render(
		<ThemeContext.Provider value={{ theme: id, colors: colors[id] }}>
			<RoomCheckItem room={room} isSelected onToggle={jest.fn()} />
		</ThemeContext.Provider>
	);

	const icon = screen.UNSAFE_getByProps({ name: 'checkbox-checked' });
	expect(getContrast(icon.props.color, colors[id].surfaceLight)).toBeGreaterThanOrEqual(3);
});
