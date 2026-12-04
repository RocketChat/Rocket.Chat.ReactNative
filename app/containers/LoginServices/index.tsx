import { useState, type ReactElement } from 'react';
import { shallowEqual } from 'react-redux';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { type IServices } from '~/selectors/login';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { COLLAPSED_SERVICE_ROWS, SERVICES_COLLAPSED_HEIGHT, SERVICE_HEIGHT } from './styles';
import ServicesSeparator from './ServicesSeparator';
import ServiceList from './ServiceList';
import { type IItemService } from './interfaces';

const isShownAsNativeButton = (service: IItemService) => service.authType !== 'not_supported' && !service.hideButtonOnMobile;

const LoginServices = ({ separator }: { separator: boolean }): ReactElement => {
	const [collapsed, setCollapsed] = useState(true);

	const { Gitlab_URL, CAS_enabled, CAS_login_url } = useAppSelector(
		state => ({
			Gitlab_URL: state.settings.API_Gitlab_URL as string,
			CAS_enabled: state.settings.CAS_enabled as boolean,
			CAS_login_url: state.settings.CAS_login_url as string
		}),
		shallowEqual
	);
	const server = useAppSelector(state => state.server.server);
	const allServices = useAppSelector(state => state.login.services as IServices, shallowEqual);
	const filteredServices = Object.fromEntries(
		Object.entries(allServices).filter(([, service]) => isShownAsNativeButton(service))
	) as IServices;
	const { length } = Object.values(filteredServices);
	const enableLoginOnWebButton = Object.values(allServices).length > length;
	const totalServices = length + Number(enableLoginOnWebButton);
	const heightButtons = useSharedValue(SERVICES_COLLAPSED_HEIGHT);

	const animatedStyle = useAnimatedStyle(() => ({
		overflow: 'hidden',
		height: withTiming(heightButtons.value, { duration: 300, easing: Easing.inOut(Easing.quad) })
	}));

	const onPressButtonSeparator = () => {
		heightButtons.set(collapsed ? SERVICE_HEIGHT * totalServices : SERVICES_COLLAPSED_HEIGHT);
		setCollapsed(prevState => !prevState);
	};

	if (totalServices > COLLAPSED_SERVICE_ROWS && separator) {
		return (
			<>
				<Animated.View style={animatedStyle}>
					<ServiceList
						services={filteredServices}
						CAS_enabled={CAS_enabled}
						CAS_login_url={CAS_login_url}
						Gitlab_URL={Gitlab_URL}
						server={server}
						collapsed={collapsed}
						showLoginOnWebButton={enableLoginOnWebButton}
					/>
				</Animated.View>
				<ServicesSeparator
					totalServices={totalServices}
					separator={separator}
					collapsed={collapsed}
					onPress={onPressButtonSeparator}
				/>
			</>
		);
	}
	return (
		<>
			<ServiceList
				services={filteredServices}
				CAS_enabled={CAS_enabled}
				CAS_login_url={CAS_login_url}
				Gitlab_URL={Gitlab_URL}
				server={server}
				collapsed={false}
				showLoginOnWebButton={enableLoginOnWebButton}
			/>
			<ServicesSeparator
				totalServices={totalServices}
				separator={separator}
				collapsed={collapsed}
				onPress={onPressButtonSeparator}
			/>
		</>
	);
};

export default LoginServices;
