import { useNavigation } from '@react-navigation/native';
import { memo, useContext } from 'react';

import * as List from '~/containers/List';
import OmnichannelStatus from '~/ee/omnichannel/containers/OmnichannelHeader';
import { E2E_BANNER_TYPE } from '~/lib/constants/keys';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { events, logEvent } from '~/lib/methods/helpers/log';
import { GlassSurface } from '~/containers/GlassSurface';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { useTheme } from '~/theme';
import { RoomsSearchContext } from '../contexts/RoomsSearchProvider';

export type TEncryptionBanner = 'REQUEST_PASSWORD' | 'SAVE_PASSWORD';

const ListHeader = () => {
	const { colors } = useTheme();
	const bannerBackground = hasLiquidGlass ? 'transparent' : colors.strokeHighlight;
	const { searchEnabled } = useContext(RoomsSearchContext);
	const encryptionBanner = useAppSelector(state => state.encryption.banner);
	const isMasterDetail = useMasterDetail();
	const navigation = useNavigation<any>();

	if (searchEnabled) {
		return null;
	}

	const goEncryption = () => {
		logEvent(events.RL_GO_E2E_SAVE_PASSWORD);
		const isSavePassword = encryptionBanner === E2E_BANNER_TYPE.SAVE_PASSWORD;
		if (isMasterDetail) {
			const screen = isSavePassword ? 'E2ESaveYourPasswordView' : 'E2EEnterYourPasswordView';
			navigation.navigate('ModalStackNavigator', { screen });
		} else {
			const screen = isSavePassword ? 'E2ESaveYourPasswordStackNavigator' : 'E2EEnterYourPasswordStackNavigator';
			navigation.navigate(screen);
		}
	};

	return (
		<>
			{encryptionBanner ? (
				<>
					<GlassSurface shape='banner'>
						<List.Item
							title={
								encryptionBanner === E2E_BANNER_TYPE.REQUEST_PASSWORD ? 'Enter_E2EE_Password' : 'Save_Your_Encryption_Password'
							}
							left={() => <List.Icon name='encrypted' color={hasLiquidGlass ? colors.strokeHighlight : colors.fontWhite} />}
							underlayColor={bannerBackground}
							backgroundColor={bannerBackground}
							color={hasLiquidGlass ? colors.fontDefault : colors.fontWhite}
							onPress={goEncryption}
							testID='listheader-encryption'
						/>
					</GlassSurface>
					{!hasLiquidGlass ? <List.Separator /> : null}
				</>
			) : null}
			<OmnichannelStatus />
		</>
	);
};

export default memo(ListHeader);
