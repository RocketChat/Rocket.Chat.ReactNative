import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useDispatch } from 'react-redux';
import { useForm, useWatch } from 'react-hook-form';
import * as yup from 'yup';
import { yupResolver } from '@hookform/resolvers/yup';

import KeyboardView from '~/containers/KeyboardView';
import scrollPersistTaps from '~/lib/methods/helpers/scrollPersistTaps';
import I18n from '~/i18n';
import { headerLeftCloseModal } from '~/lib/methods/helpers/navigation/headerActions';
import { getUserSelector } from '~/selectors/login';
import { ControlledFormTextInput } from '~/containers/TextInput/ControlledFormTextInput';
import { createDiscussionRequest, type ICreateDiscussionRequestData } from '~/actions/createDiscussion';
import SafeAreaView from '~/containers/SafeAreaView';
import { events, logEvent } from '~/lib/methods/helpers/log';
import styles from './styles';
import SelectChannel from './SelectChannel';
import { type ICreateChannelViewProps, type IResult, type IError } from './interfaces';
import { type ISearchLocal } from '~/definitions/ISearch';
import { type ISubscription } from '~/definitions/ISubscription';
import { E2E_ROOM_TYPES } from '~/lib/constants/keys';
import { getRoomTitle } from '~/lib/methods/helpers/getRoomTitle';
import * as List from '~/containers/List';
import Switch from '~/containers/Switch';
import Button from '~/containers/Button';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { useTheme } from '~/theme';
import handleSubmitEvent from './utils/handleSubmitEvent';
import useA11yErrorAnnouncement from '~/lib/hooks/useA11yErrorAnnouncement';
import SelectedUsers from '~/containers/SelectedUsers';
import { type ISelectedUser } from '~/reducers/selectedUsers';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';

const CreateDiscussionView = ({ route, navigation }: ICreateChannelViewProps) => {
	const schema = yup.object().shape({
		name: yup.string().required(I18n.t('Discussion_name_required'))
	});
	const { colors } = useTheme();
	const dispatch = useDispatch();
	const {
		server,
		error,
		blockUnauthenticatedAccess,
		encryptionEnabled,
		failure,
		loading,
		result,
		serverVersion,
		user,
		selectedUsers,
		useRealName
	} = useAppSelector(state => ({
		selectedUsers: state.selectedUsers.users,
		user: getUserSelector(state),
		server: state.server.server,
		error: state.createDiscussion.error as IError,
		failure: state.createDiscussion.failure,
		loading: state.createDiscussion.isFetching,
		result: state.createDiscussion.result as IResult,
		blockUnauthenticatedAccess: !!(state.settings.Accounts_AvatarBlockUnauthenticatedAccess || true),
		serverVersion: state.server.version as string,
		encryptionEnabled: state.encryption.enabled,
		useRealName: state.settings.UI_Use_Real_Name as boolean
	}));
	const isMasterDetail = useMasterDetail();

	const [channel, setChannel] = useState<ISubscription | ISearchLocal>(route.params?.channel);
	const [encrypted, setEncrypted] = useState<boolean>(encryptionEnabled);
	const [users, setUsers] = useState<ISelectedUser[]>(selectedUsers);
	const message = route.params?.message;
	const {
		control,
		handleSubmit,
		formState: { errors }
	} = useForm({
		defaultValues: {
			name: message?.msg || ''
		},
		resolver: yupResolver(schema)
	});

	const inputValues = useWatch({ control });
	const prevLoading = useRef<boolean>(loading);
	const isEncryptionEnabled = encryptionEnabled && E2E_ROOM_TYPES[channel?.t];

	const selectChannel = ({ value }: { value: ISearchLocal }) => {
		logEvent(events.CD_SELECT_CHANNEL);
		setChannel(value);
		setEncrypted(value?.encrypted);
	};

	const onEncryptedChange = (value: boolean) => {
		logEvent(events.CD_TOGGLE_ENCRY);
		setEncrypted(value);
	};

	const removeUser = (user: ISelectedUser) => {
		setUsers(prevState => prevState.filter(item => item._id !== user._id));
	};

	const submit = () => {
		const pmid = message?.id;
		const reply = '';
		const { name: t_name } = inputValues;

		if (!t_name || (!channel.prid && !channel.rid)) {
			return;
		}

		const params: ICreateDiscussionRequestData = {
			prid: ('prid' in channel && channel.prid) || channel.rid,
			pmid,
			t_name,
			reply,
			users: users.map(item => item.name),
			category: route.params?.categoryId
		};
		if (isEncryptionEnabled) {
			params.encrypted = encrypted ?? false;
		}
		dispatch(createDiscussionRequest(params));
	};

	useA11yErrorAnnouncement({ errors, inputValues });

	useEffect(() => {
		if (loading === prevLoading.current) {
			prevLoading.current = loading;
			return;
		}

		handleSubmitEvent({ loading, failure, isMasterDetail, error, result });
		prevLoading.current = loading;
	}, [loading]);

	useLayoutEffect(() => {
		const showCloseModal = route.params?.showCloseModal;
		navigation.setOptions({
			title: I18n.t('Create_Discussion'),
			...(showCloseModal ? headerLeftCloseModal(navigation) : { headerLeft: undefined })
		});
	}, [navigation, route]);

	return (
		<KeyboardView style={styles.container} backgroundColor={colors.surfaceTint}>
			<SafeAreaView testID='create-discussion-view' style={{ backgroundColor: colors.surfaceTint }}>
				<ScrollView contentInsetAdjustmentBehavior={nativeHeaderContentInset} {...scrollPersistTaps}>
					<Text style={[styles.description, { color: colors.fontDefault }]}>{I18n.t('Discussion_Desc')}</Text>
					<View style={styles.form}>
						<SelectChannel
							server={server}
							userId={user.id}
							token={user.token}
							initial={channel && { text: getRoomTitle(channel) }}
							onChannelSelect={selectChannel}
							blockUnauthenticatedAccess={blockUnauthenticatedAccess}
							serverVersion={serverVersion}
						/>
						<ControlledFormTextInput
							control={control}
							name='name'
							required
							error={errors.name?.message}
							label={I18n.t('Discussion_name')}
							testID='multi-select-discussion-name'
							containerStyle={styles.inputStyle}
						/>
					</View>

					{isEncryptionEnabled ? (
						<View style={styles.encryptionContainer}>
							<List.Item
								title='Encrypted'
								right={() => <Switch value={encrypted} onValueChange={onEncryptedChange} testID='room-actions-encrypt' />}
								additionalAccessibilityLabel={encrypted}
								backgroundColor={colors.surfaceTint}
							/>
						</View>
					) : null}

					{users.length > 0 ? <SelectedUsers onPress={removeUser} users={users} useRealName={useRealName} /> : null}

					<Button
						testID='create-discussion-submit'
						style={{ marginTop: 36 }}
						title={I18n.t('Create_Discussion')}
						onPress={handleSubmit(submit)}
					/>
				</ScrollView>
			</SafeAreaView>
		</KeyboardView>
	);
};

export default CreateDiscussionView;
