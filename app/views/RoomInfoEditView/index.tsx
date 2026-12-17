import { useLayoutEffect, useRef } from 'react';
import { BlockContext } from '@rocket.chat/ui-kit';
import { dequal } from 'dequal';
import { AccessibilityInfo, Alert, Keyboard, ScrollView, Text, View } from 'react-native';
import { useScrollBottomInset } from '~/lib/hooks/useScrollBottomInset';
import { useForm, useWatch } from 'react-hook-form';
import { type SetValueConfig } from 'react-hook-form';
import * as yup from 'yup';
import { yupResolver } from '@hookform/resolvers/yup';

import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { usePermissions } from '~/lib/hooks/usePermissions';
import { AvatarWithEdit } from '~/containers/Avatar';
import { sendLoadingEvent } from '~/containers/Loading';
import SafeAreaView from '~/containers/SafeAreaView';
import { ControlledFormTextInput } from '~/containers/TextInput/ControlledFormTextInput';
import { LISTENER } from '~/containers/Toast';
import { MultiSelect } from '~/containers/UIKit/MultiSelect';
import { type IBaseScreen } from '~/definitions';
import { type IRoomSettings } from '~/definitions/IRoom';
import { type ISubscription, SubscriptionType } from '~/definitions/ISubscription';
import I18n from '~/i18n';
import KeyboardView from '~/containers/KeyboardView';
import { type ModalStackParamList } from '~/stacks/MasterDetailStack/types';
import { type ChatsStackParamList } from '~/stacks/types';
import { useTheme } from '~/theme';
import EventEmitter from '~/lib/methods/helpers/events';
import log, { events, logEvent } from '~/lib/methods/helpers/log';
import { getServerError } from '~/lib/methods/helpers/getServerError';
import { MessageTypeValues } from './messageTypes';
import scrollPersistTaps from '~/lib/methods/helpers/scrollPersistTaps';
import sharedStyles from '../Styles';
import styles from './styles';
import SwitchContainer from './SwitchContainer';
import { getRoomTitle } from '~/lib/methods/helpers/getRoomTitle';
import { compareServerVersion } from '~/lib/methods/helpers/compareServerVersion';
import { showErrorAlert } from '~/lib/methods/helpers/info';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';
import { random } from '~/lib/methods/helpers/random';
import { saveRoomSettings, toggleArchiveRoom } from '~/lib/services/restApi';
import Button from '~/containers/Button';
import useRoomSubscription from './hooks/useRoomSubscription';
import useRoomDeletionActions from './hooks/useRoomDeletionActions';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';
import { screenBackgroundColor } from '~/lib/methods/helpers/screenBackgroundColor';

interface IRoomInfoEditViewProps extends IBaseScreen<ChatsStackParamList | ModalStackParamList, 'RoomInfoEditView'> {}

const MESSAGE_TYPE_VALUES = MessageTypeValues.map(m => ({
	value: m.value,
	text: { text: I18n.t('Hide_type_messages', { type: I18n.t(m.text) }) }
}));

const dirtyOptions: SetValueConfig = {
	shouldDirty: true
};

const schema = yup.object().shape({
	name: yup.string().required(I18n.t('Name_required'))
});

const RoomInfoEditView = ({ navigation, route }: IRoomInfoEditViewProps) => {
	const { colors } = useTheme();
	const bottom = useScrollBottomInset();
	const { encryptionEnabled, serverVersion } = useAppSelector(state => ({
		serverVersion: state.server.version as string,
		encryptionEnabled: state.encryption.enabled
	}));
	const randomValueRef = useRef('');
	const {
		control,
		clearErrors,
		setFocus,
		setError,
		setValue,
		getValues,
		formState: { errors, isDirty }
	} = useForm({
		defaultValues: {
			name: '',
			topic: '',
			announcement: '',
			description: '',
			joinCode: '',
			t: false,
			ro: false,
			reactWhenReadOnly: false,
			readOnly: false,
			systemMessages: [] as string[],
			enableSysMes: false,
			encrypted: false,
			archived: false
		},
		mode: 'onChange',
		resolver: yupResolver(schema)
	});

	const initializeRoomState = (room: ISubscription) => {
		const { description, topic, announcement, t, ro, reactWhenReadOnly, joinCodeRequired, encrypted } = room;
		const sysMes = room.sysMes as string[];
		const newRandomValue = random(15);

		randomValueRef.current = newRandomValue;
		setValue('archived', room.archived);
		setValue('name', getRoomTitle(room));
		setValue('description', description || '');
		setValue('topic', topic || '');
		setValue('announcement', announcement || '');
		setValue('joinCode', joinCodeRequired ? newRandomValue : '');
		setValue('t', t !== 'p');
		setValue('readOnly', ro);
		setValue('systemMessages', sysMes);
		setValue('reactWhenReadOnly', !!reactWhenReadOnly);
		setValue('encrypted', !!encrypted);
	};
	const [archived, enableSysMes, encrypted, reactWhenReadOnly, readOnly, systemMessages, t] = useWatch({
		control,
		name: ['archived', 'enableSysMes', 'encrypted', 'reactWhenReadOnly', 'readOnly', 'systemMessages', 't']
	});
	const { room } = useRoomSubscription({
		rid: route.params?.rid,
		initializeRoomState
	});

	const [
		setReadOnlyPermission,
		setReactWhenReadOnlyPermission,
		archiveRoomPermission,
		unarchiveRoomPermission,
		deleteCPermission,
		deletePPermission,
		deleteTeamPermission
	] = usePermissions(
		['set-readonly', 'set-react-when-readonly', 'archive-room', 'unarchive-room', 'delete-c', 'delete-p', 'delete-team'],
		route.params?.rid
	);

	const { deleteTeam, deleteRoom } = useRoomDeletionActions({
		navigation,
		room,
		deleteCPermission,
		deletePPermission
	});

	const submit = async () => {
		const { name, description, topic, announcement, joinCode } = getValues();
		const saveFailedMessage = I18n.t('There_was_an_error_while_action', { action: I18n.t('saving_settings') });
		logEvent(events.RI_EDIT_SAVE);
		Keyboard.dismiss();

		sendLoadingEvent({ visible: true });
		let error = false;

		if (!isDirty) {
			showErrorAlert(I18n.t('Nothing_to_save'));
			return;
		}

		clearErrors();

		const params = {} as IRoomSettings;

		// Name
		if (getRoomTitle(room) !== name) {
			params.roomName = name;
		}
		// Description
		if (room.description !== description) {
			params.roomDescription = description;
		}
		// Topic
		if (room.topic !== topic) {
			params.roomTopic = topic;
		}
		// Announcement
		if (room.announcement !== announcement) {
			params.roomAnnouncement = announcement;
		}
		// Room Type
		if ((room.t === SubscriptionType.CHANNEL) !== t) {
			params.roomType = t ? ('c' as SubscriptionType) : ('p' as SubscriptionType);
		}
		// Read Only
		if (room.ro !== readOnly) {
			params.readOnly = readOnly;
		}
		// React When Read Only
		if ((room.reactWhenReadOnly || false) !== reactWhenReadOnly) {
			params.reactWhenReadOnly = reactWhenReadOnly;
		}

		if (!dequal(room.sysMes, systemMessages)) {
			params.systemMessages = systemMessages as string[];
		}

		// Join Code
		if (room.joinCodeRequired && randomValueRef.current !== joinCode) {
			params.joinCode = joinCode;
		}

		// Encrypted
		if (room.encrypted !== encrypted) {
			params.encrypted = encrypted;
		}

		try {
			await saveRoomSettings(room.rid, params);
		} catch (e: any) {
			const { code, reason } = getServerError(e);
			const nameErrors: Partial<Record<string, string>> = {
				'error-invalid-room-name': I18n.t('error-invalid-room-name', { room_name: name }),
				'error-duplicate-channel-name': I18n.t('Channel_name_already_taken')
			};
			const nameError = nameErrors[code];

			if (nameError) {
				setError('name', { message: nameError, type: 'validate' });
				setFocus('name');
			}

			AccessibilityInfo.announceForAccessibility(nameError || reason || saveFailedMessage);

			error = true;
			log(e);
		}

		sendLoadingEvent({ visible: false });
		setTimeout(() => {
			if (error) {
				logEvent(events.RI_EDIT_SAVE_F);
				showErrorAlert(saveFailedMessage);
			} else {
				EventEmitter.emit(LISTENER, { message: I18n.t('Settings_succesfully_changed') });
			}
		}, 100);
	};

	const toggleArchive = () => {
		const { rid, archived, t } = room;

		const action = I18n.t(`${archived ? 'un' : ''}archive`);
		Alert.alert(
			I18n.t('Are_you_sure_question_mark'),
			I18n.t('Do_you_really_want_to_key_this_room_question_mark', { key: action }),
			[
				{
					text: I18n.t('Cancel'),
					style: 'cancel'
				},
				{
					text: I18n.t('Yes_action_it', { action }),
					style: 'destructive',
					onPress: async () => {
						try {
							logEvent(events.RI_EDIT_TOGGLE_ARCHIVE);
							await toggleArchiveRoom(rid, t as SubscriptionType, !archived);
						} catch (e) {
							logEvent(events.RI_EDIT_TOGGLE_ARCHIVE_F);
							log(e);
						}
					}
				}
			],
			{ cancelable: false }
		);
	};

	const hasDeletePermission = () => {
		if (room.teamMain) {
			return deleteTeamPermission;
		}

		if (room.t === 'p') {
			return deletePPermission;
		}

		return deleteCPermission;
	};

	const renderSystemMessages = () => {
		if (!enableSysMes) {
			return null;
		}

		const values = Array.isArray(systemMessages)
			? MESSAGE_TYPE_VALUES.filter((option: any) => systemMessages.includes(option.value))
			: [];

		return (
			<MultiSelect
				options={MESSAGE_TYPE_VALUES}
				onChange={({ value }) => setValue('systemMessages', value)}
				placeholder={{ text: I18n.t('Hide_System_Messages') }}
				value={values}
				context={BlockContext.FORM}
				multiselect
			/>
		);
	};

	const handleEditAvatar = () => {
		navigation.navigate('ChangeAvatarView', { titleHeader: I18n.t('Room_Info'), room, t: room.t, context: 'room' });
	};

	const toggleRoomType = (value: boolean) => {
		logEvent(events.RI_EDIT_TOGGLE_ROOM_TYPE);
		setValue('t', value, dirtyOptions);
		setValue('encrypted', value && encrypted, dirtyOptions);
	};

	const toggleReadOnly = (value: boolean) => {
		logEvent(events.RI_EDIT_TOGGLE_READ_ONLY);
		setValue('readOnly', value, dirtyOptions);
	};

	const toggleReactions = (value: boolean) => {
		logEvent(events.RI_EDIT_TOGGLE_REACTIONS);
		setValue('reactWhenReadOnly', value, dirtyOptions);
	};

	const toggleHideSystemMessages = (value: boolean) => {
		logEvent(events.RI_EDIT_TOGGLE_SYSTEM_MSG);
		setValue('enableSysMes', value, dirtyOptions);
		setValue('systemMessages', value ? systemMessages : [], dirtyOptions);
	};

	const toggleEncrypted = (value: boolean) => {
		logEvent(events.RI_EDIT_TOGGLE_ENCRYPTED);
		setValue('encrypted', value, dirtyOptions);
	};

	const onResetPress = () => {
		logEvent(events.RI_EDIT_RESET);
		initializeRoomState(room);
		clearErrors();
	};

	const onDeletePress = () => {
		if (room.teamMain) {
			deleteTeam();
		} else {
			deleteRoom();
		}
	};

	useLayoutEffect(() => {
		navigation.setOptions({ title: I18n.t('Room_Info_Edit') });
	}, [navigation, route]);

	return (
		<KeyboardView>
			<SafeAreaView testID='room-info-edit-view' style={{ backgroundColor: screenBackgroundColor(colors, 'surfaceRoom') }}>
				<ScrollView
					contentInsetAdjustmentBehavior={nativeHeaderContentInset}
					contentContainerStyle={[sharedStyles.containerScrollView, { paddingBottom: bottom }]}
					testID='room-info-edit-view-list'
					{...scrollPersistTaps}>
					<View style={styles.avatarContainer}>
						<AvatarWithEdit
							editAccessibilityLabel={I18n.t('Edit_Room_Photo')}
							type={room.t}
							text={room.name}
							rid={room.rid}
							handleEdit={handleEditAvatar}
						/>
					</View>
					<View style={styles.inputs}>
						<ControlledFormTextInput
							control={control}
							name='name'
							label={I18n.t('Name')}
							error={errors.name?.message}
							onSubmitEditing={() => {
								setFocus('topic');
							}}
							testID='room-info-edit-view-name'
							required
						/>
						<ControlledFormTextInput
							control={control}
							name='topic'
							label={I18n.t('Topic')}
							error={errors.topic?.message}
							onSubmitEditing={() => {
								setFocus('announcement');
							}}
							testID='room-info-edit-view-topic'
							textContentType='none'
							autoComplete='off'
							importantForAutofill='no'
						/>
						<ControlledFormTextInput
							control={control}
							name='announcement'
							error={errors.announcement?.message}
							onSubmitEditing={() => {
								setFocus('description');
							}}
							label={I18n.t('Announcement')}
							testID='room-info-edit-view-announcement'
							textContentType='none'
							autoComplete='off'
							importantForAutofill='no'
						/>
						<ControlledFormTextInput
							control={control}
							name='description'
							error={errors.description?.message}
							onSubmitEditing={() => {
								setFocus('joinCode');
							}}
							label={I18n.t('Description')}
							testID='room-info-edit-view-description'
							textContentType='none'
							autoComplete='off'
							importantForAutofill='no'
						/>
					</View>

					<ControlledFormTextInput
						control={control}
						name='joinCode'
						error={errors.joinCode?.message}
						onSubmitEditing={() => {
							setFocus('description');
						}}
						label={I18n.t('Room_Password')}
						secureTextEntry
						testID='room-info-edit-view-password'
						autoComplete={isAndroid ? 'new-password' : undefined}
						textContentType={isAndroid ? 'newPassword' : undefined}
						importantForAutofill={isAndroid ? 'yes' : undefined}
					/>
					<View style={styles.switches}>
						<SwitchContainer
							value={t}
							leftLabelPrimary={I18n.t('Public')}
							leftLabelSecondary={
								room.teamMain ? I18n.t('Everyone_can_access_this_team') : I18n.t('Everyone_can_access_this_channel')
							}
							onValueChange={toggleRoomType}
							testID='room-info-edit-view-t'
						/>

						<SwitchContainer
							value={readOnly}
							leftLabelPrimary={I18n.t('Read_Only')}
							leftLabelSecondary={
								room.teamMain
									? I18n.t('All_users_in_the_team_can_write_new_messages')
									: I18n.t('All_users_in_the_channel_can_write_new_messages')
							}
							onValueChange={toggleReadOnly}
							disabled={!setReadOnlyPermission || room.broadcast}
							testID='room-info-edit-view-ro'
						/>
						{readOnly && !room.broadcast ? (
							<SwitchContainer
								value={reactWhenReadOnly as boolean}
								leftLabelPrimary={I18n.t('No_Reactions')}
								leftLabelSecondary={I18n.t('Reactions_are_disabled')}
								onValueChange={toggleReactions}
								disabled={!setReactWhenReadOnlyPermission}
								testID='room-info-edit-view-react-when-ro'
							/>
						) : null}
						{room.broadcast
							? [
									<Text key='broadcast' style={styles.broadcast}>
										{I18n.t('Broadcast')}
									</Text>,
									<View key='broadcast-divider' style={[styles.divider, { borderColor: colors.strokeLight }]} />
								]
							: null}
						{serverVersion && !compareServerVersion(serverVersion, 'lowerThan', '3.0.0') ? (
							<SwitchContainer
								value={enableSysMes as boolean}
								leftLabelPrimary={I18n.t('Hide_System_Messages')}
								testID='room-info-edit-switch-system-messages'
								onValueChange={toggleHideSystemMessages}
								labelContainerStyle={styles.hideSystemMessages}
								leftLabelStyle={styles.systemMessagesLabel}>
								{renderSystemMessages()}
							</SwitchContainer>
						) : null}
						{encryptionEnabled ? (
							<SwitchContainer
								value={encrypted as boolean}
								disabled={!t}
								leftLabelPrimary={I18n.t('Encrypted')}
								leftLabelSecondary={I18n.t('End_to_end_encrypted_room')}
								testID='room-info-edit-switch-encrypted'
								onValueChange={toggleEncrypted}
								labelContainerStyle={styles.hideSystemMessages}
								leftLabelStyle={styles.systemMessagesLabel}
							/>
						) : null}
					</View>
					<Button
						title={I18n.t('Save_Changes')}
						onPress={submit}
						disabled={!isDirty}
						testID='room-info-edit-view-submit'
						style={{ marginBottom: 0 }}
					/>
					<View style={[styles.divider, { borderColor: colors.strokeLight }]} />

					<Button
						backgroundColor={colors.buttonBackgroundSecondaryDefault}
						title={I18n.t('RESET')}
						color={colors.buttonFontSecondary}
						onPress={onResetPress}
						disabled={!isDirty}
						testID='room-info-edit-view-reset'
					/>
					<Button
						backgroundColor={colors.buttonBackgroundSecondaryDefault}
						color={colors.fontTitlesLabels}
						title={archived ? I18n.t('UNARCHIVE') : I18n.t('ARCHIVE')}
						onPress={toggleArchive}
						disabled={archived ? !unarchiveRoomPermission : !archiveRoomPermission}
						testID={archived ? 'room-info-edit-view-unarchive' : 'room-info-edit-view-archive'}
						style={{ marginBottom: 0 }}
					/>

					<View style={[styles.divider, { borderColor: colors.strokeLight }]} />
					<Button
						color={colors.buttonFontSecondaryDanger}
						backgroundColor={colors.buttonBackgroundSecondaryDefault}
						title={I18n.t('Delete')}
						onPress={onDeletePress}
						disabled={!hasDeletePermission()}
						testID='room-info-edit-view-delete'
					/>
				</ScrollView>
			</SafeAreaView>
		</KeyboardView>
	);
};

export default RoomInfoEditView;
