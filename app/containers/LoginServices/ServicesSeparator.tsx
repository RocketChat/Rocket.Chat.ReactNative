import Button from '../Button';
import OrSeparator from '../OrSeparator';
import { useTheme } from '~/theme';
import styles from './styles';
import I18n from '~/i18n';
import { type IServicesSeparator } from './interfaces';

const ServicesSeparator = ({ collapsible, collapsed, onPress }: IServicesSeparator) => {
	const { colors } = useTheme();

	return (
		<>
			{collapsible ? (
				<Button
					title={collapsed ? I18n.t('Onboarding_more_options') : I18n.t('Onboarding_less_options')}
					type='secondary'
					onPress={onPress}
					style={styles.options}
					color={colors.fontHint}
				/>
			) : null}
			<OrSeparator />
		</>
	);
};

export default ServicesSeparator;
