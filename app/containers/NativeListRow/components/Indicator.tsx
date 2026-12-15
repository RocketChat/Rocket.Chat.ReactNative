import { I18nManager } from 'react-native';

import ListIcon from '~/containers/List/components/ListIcon';
import { useTheme } from '~/theme';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';

export type TIndicator = 'disclosure' | 'external' | 'check';

const ICONS = {
	disclosure: 'chevron-right',
	external: 'new-window',
	check: 'check'
} as const;

const MIRRORED = { transform: [{ scaleX: -1 }] };

const Indicator = ({ indicator }: { indicator: TIndicator }) => {
	const { colors } = useTheme();
	const iosColor = indicator === 'check' ? colors.badgeBackgroundLevel2 : colors.fontHint;

	return (
		<ListIcon
			name={ICONS[indicator]}
			color={isIOS ? iosColor : undefined}
			style={I18nManager.isRTL && indicator !== 'check' ? MIRRORED : undefined}
		/>
	);
};

export default Indicator;
