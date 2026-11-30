import { useNavigation } from '@react-navigation/native';
import { Fragment, type ReactElement, useEffect, useState } from 'react';
import { FlatList, StyleSheet } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useForm, useWatch } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import useA11yErrorAnnouncement from '~/lib/hooks/useA11yErrorAnnouncement';
import { setUser } from '~/actions/login';
import { headerLeftClose } from '~/lib/methods/helpers/navigation/headerActions';
import * as List from '~/containers/List';
import { sendLoadingEvent } from '~/containers/Loading';
import SafeAreaView from '~/containers/SafeAreaView';
import StatusIcon from '~/containers/Status/Status';
import { ControlledFormTextInput } from '~/containers/TextInput/ControlledFormTextInput';
import { type IApplicationState } from '~/definitions/redux';
import { type TUserStatus } from '~/definitions/TUserStatus';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import I18n from '~/i18n';
import { showToast } from '~/lib/methods/helpers/showToast';
import { setUserStatus } from '~/lib/services/restApi';
import { getUserSelector } from '~/selectors/login';
import { showErrorAlertWithEMessage } from '~/lib/methods/helpers/info';
import { compareServerVersion } from '~/lib/methods/helpers/compareServerVersion';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import log, { events, logEvent } from '~/lib/methods/helpers/log';
import { useTheme } from '~/theme';
import { USER_STATUS_TEXT_MAX_LENGTH } from '~/lib/constants/maxLength';
import ClearAfterPicker, { type ClearAfterValue, computeExpiresAt, getInitialClearAfterState } from './ClearAfterPicker';
import FooterComponent from './FooterComponent';

const validationSchema = yup.object().shape({
	statusText: yup
		.string()
		.max(USER_STATUS_TEXT_MAX_LENGTH, I18n.t('Status_text_limit_exceeded', { limit: USER_STATUS_TEXT_MAX_LENGTH }))
});

interface IStatus {
	id: TUserStatus;
	name: string;
}

const STATUS: IStatus[] = [
	{
		id: 'online',
		name: 'Online'
	},
	{
		id: 'busy',
		name: 'Busy'
	},
	{
		id: 'away',
		name: 'Away'
	},
	{
		id: 'offline',
		name: 'Offline'
	}
];

const styles = StyleSheet.create({
	inputContainer: {
		paddingHorizontal: 16,
		marginTop: 24,
		marginBottom: 12
	},
	inputStyle: {
		borderRadius: 0,
		borderTopWidth: 1,
		borderBottomWidth: 1
	},
	rowInputContainer: {
		marginBottom: 0
	},
	rowInputStyle: {
		borderWidth: 0,
		backgroundColor: 'transparent'
	}
});

const StatusView = (): ReactElement => {
	const user = useSelector((state: IApplicationState) => getUserSelector(state));
	const isMasterDetail = useMasterDetail();
	const Accounts_AllowInvisibleStatusOption = useSelector(
		(state: IApplicationState) => state.settings.Accounts_AllowInvisibleStatusOption
	);
	const serverVersion = useSelector((state: IApplicationState) => state.server.version);
	const supportsStatusExpiry = compareServerVersion(serverVersion, 'greaterThanOrEqualTo', '8.6.0');

	const [defaultFormValues] = useState(() => ({ statusText: user.statusText || '', status: user.status }));

	const {
		control,
		setValue,
		formState: { errors, isValid }
	} = useForm({
		mode: 'onChange',
		defaultValues: defaultFormValues,
		resolver: yupResolver(validationSchema)
	});
	const [statusText, status] = useWatch({ control, name: ['statusText', 'status'] });

	const [initialClearAfterState] = useState(() => getInitialClearAfterState(user.statusExpiresAt));
	const [clearAfter, setClearAfter] = useState<ClearAfterValue>(initialClearAfterState.value);
	const [clearAfterDate, setClearAfterDate] = useState<Date | null>(initialClearAfterState.customDate);
	const [clearAfterTouched, setClearAfterTouched] = useState(false);

	const dispatch = useDispatch();
	const { setOptions, goBack } = useNavigation();
	const { colors } = useTheme();
	const { bottom } = useSafeAreaInsets();

	const submit = async () => {
		logEvent(events.STATUS_DONE);
		if (statusText !== user.statusText || status !== user.status || clearAfterTouched) {
			const expiresAt = clearAfterTouched && supportsStatusExpiry ? computeExpiresAt(clearAfter, clearAfterDate) : undefined;
			await setCustomStatus(status, statusText, expiresAt);
		}
		goBack();
	};

	useA11yErrorAnnouncement({ errors, inputValues: { statusText, status } });

	useEffect(() => {
		const setHeader = () => {
			setOptions({
				title: I18n.t('Edit_Status'),
				...(isMasterDetail ? { headerLeft: undefined } : headerLeftClose(goBack))
			});
		};
		setHeader();
	}, [isMasterDetail]);

	const selectStatus = (id: TUserStatus) => {
		logEvent(events[`STATUS_${id.toUpperCase()}` as keyof typeof events]);
		if (status !== id) {
			setValue('status', id);
		}
	};

	const setCustomStatus = async (status: TUserStatus, statusText: string, expiresAt?: string | null) => {
		sendLoadingEvent({ visible: true });
		const statusExpiry = expiresAt !== undefined ? { statusExpiresAt: expiresAt ?? undefined } : {};
		try {
			await setUserStatus(status, statusText, expiresAt);
			dispatch(
				setUser({
					statusText,
					status,
					...statusExpiry
				})
			);
			logEvent(events.STATUS_CUSTOM);
			showToast(I18n.t('Status_saved_successfully'), 'success');
		} catch (e: any) {
			logEvent(events.STATUS_CUSTOM_F);
			showErrorAlertWithEMessage(e);
			log(e);
		}
		sendLoadingEvent({ visible: false });
	};

	const statusType = STATUS.filter(s => {
		if (s.id === 'offline' && !Accounts_AllowInvisibleStatusOption) return false;
		return true;
	});

	const isStatusChanged = () => {
		if (!isValid) {
			return true;
		}
		if (supportsStatusExpiry && clearAfterTouched) {
			return false;
		}
		const isStatusEqual = status === user.status;
		const isStatusTextEqual = (!!user.statusText && user.statusText === statusText) || (!user.statusText && !statusText);
		return isStatusEqual && isStatusTextEqual;
	};

	const handleClearAfterChange = (value: ClearAfterValue, date: Date | null) => {
		setClearAfterTouched(true);
		setClearAfter(value);
		if (date) setClearAfterDate(date);
	};

	const statusInput = (
		<ControlledFormTextInput
			name='statusText'
			control={control}
			label={I18n.t('Status')}
			value={statusText}
			containerStyle={styles.inputContainer}
			inputStyle={styles.inputStyle}
			testID='status-view-input'
			error={errors.statusText?.message}
		/>
	);

	const statusRowInput = (
		<ControlledFormTextInput
			name='statusText'
			control={control}
			accessibilityLabel={I18n.t('Status')}
			value={statusText}
			containerStyle={styles.rowInputContainer}
			inputStyle={styles.rowInputStyle}
			testID='status-view-input'
			error={errors.statusText?.message}
		/>
	);

	const renderStatus = ({ id, name }: IStatus) => (
		<List.Radio
			isSelected={status === id}
			additionalAccessibilityLabel={status === id ? I18n.t('Current_Status') : ''}
			title={name}
			onPress={() => selectStatus(id)}
			testID={`status-view-${id}`}
			value={id}
			left={() => <StatusIcon size={24} status={id} />}
		/>
	);

	const renderFooter = (showClearAfterPicker: boolean) => (
		<FooterComponent
			supportsStatusExpiry={showClearAfterPicker}
			clearAfter={clearAfter}
			clearAfterDate={clearAfterDate}
			onClearAfterChange={handleClearAfterChange}
			disabled={isStatusChanged()}
			onSubmit={submit}
		/>
	);

	if (isIOS) {
		return (
			<SafeAreaView testID='status-view' style={{ backgroundColor: colors.surfaceTint, paddingTop: 16, paddingBottom: bottom }}>
				<List.Container backgroundHidden>
					<List.Section title='Status'>{statusRowInput}</List.Section>
					<List.Section>
						{statusType.map(statusOption => (
							<Fragment key={statusOption.id}>{renderStatus(statusOption)}</Fragment>
						))}
					</List.Section>
					{supportsStatusExpiry ? (
						<ClearAfterPicker value={clearAfter} customDate={clearAfterDate} onChange={handleClearAfterChange} />
					) : null}
				</List.Container>
				{renderFooter(false)}
			</SafeAreaView>
		);
	}

	return (
		<SafeAreaView testID='status-view'>
			<FlatList
				data={statusType}
				keyExtractor={item => item.id}
				renderItem={({ item }) => (
					<>
						{renderStatus(item)}
						<List.Separator />
					</>
				)}
				ListHeaderComponent={
					<>
						{statusInput}
						<List.Separator />
					</>
				}
				ListFooterComponent={renderFooter(supportsStatusExpiry)}
				style={{ backgroundColor: colors.surfaceTint }}
				contentContainerStyle={{ paddingBottom: bottom }}
			/>
		</SafeAreaView>
	);
};

export default StatusView;
