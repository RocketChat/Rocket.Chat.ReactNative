import Button from '../Button';
import OrSeparator from '../OrSeparator';
import { useTheme } from '~/theme';
import styles, { COLLAPSED_SERVICE_ROWS } from './styles';
import I18n from '~/i18n';
import { type IServicesSeparator } from './interfaces';

const ServicesSeparator = ({ separator, collapsed, onPress, totalServices }: IServicesSeparator) => {
	const { colors } = useTheme();

	if (totalServices > COLLAPSED_SERVICE_ROWS && separator) {
		return (
			<>
				<Button
					title={collapsed ? I18n.t('Onboarding_more_options') : I18n.t('Onboarding_less_options')}
					type='secondary'
					onPress={onPress}
					style={styles.options}
					color={colors.fontHint}
				/>
				<OrSeparator />
			</>
		);
	}
	if (totalServices > 0 && separator) {
		return <OrSeparator />;
	}
	return null;
};

export default ServicesSeparator;
