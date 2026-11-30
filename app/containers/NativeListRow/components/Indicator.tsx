import { I18nManager } from 'react-native';

import ListIcon from '~/containers/List/components/ListIcon';
import { useTheme } from '~/theme';

export type TIndicator = 'disclosure' | 'external' | 'check';

const ICONS = {
	disclosure: 'chevron-right',
	external: 'new-window',
	check: 'check'
} as const;

const RTL_MIRROR = {
	disclosure: { transform: [{ rotate: '180deg' }] },
	external: { transform: [{ rotateY: '180deg' }] },
	check: undefined
} as const;

const Indicator = ({ indicator }: { indicator: TIndicator }) => {
	const { colors } = useTheme();

	return (
		<ListIcon
			name={ICONS[indicator]}
			color={indicator === 'check' ? colors.badgeBackgroundLevel2 : colors.fontHint}
			style={I18nManager.isRTL ? RTL_MIRROR[indicator] : undefined}
		/>
	);
};

export default Indicator;
