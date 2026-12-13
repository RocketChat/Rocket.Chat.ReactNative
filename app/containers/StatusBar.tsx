import { StatusBar as StatusBarRN } from 'react-native';

import { isLightTheme } from '~/lib/constants/colors';
import { useTheme } from '../theme';

interface IStatusBar {
	barStyle?: 'light' | 'dark';
}

const StatusBar = ({ barStyle }: IStatusBar) => {
	const { theme } = useTheme();
	const contentStyle = barStyle ?? (isLightTheme(theme) ? 'dark' : 'light');
	return <StatusBarRN animated barStyle={`${contentStyle}-content`} />;
};

export default StatusBar;
