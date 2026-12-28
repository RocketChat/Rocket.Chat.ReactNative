import { useLayoutEffect, useReducer, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { type RouteProp, useNavigation, usePreventRemove, useRoute } from '@react-navigation/native';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { shallowEqual } from 'react-redux';
import { useForm } from 'react-hook-form';

import { textInputDebounceTime } from '~/lib/constants/debounceConfig';
import KeyboardView from '~/containers/KeyboardView';
import sharedStyles from '../Styles';
import scrollPersistTaps from '~/lib/methods/helpers/scrollPersistTaps';
import { showConfirmationAlert, showErrorAlert } from '~/lib/methods/helpers/info';
import { useTheme } from '~/theme';
import SafeAreaView from '~/containers/SafeAreaView';
import * as List from '~/containers/List';
import styles from './styles';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { getUserSelector } from '~/selectors/login';
import Avatar from '~/containers/Avatar';
import AvatarPresentational from '~/containers/Avatar/Avatar';
import Button from '~/containers/Button';
import I18n from '~/i18n';
import { type ChatsStackParamList } from '~/stacks/types';
import { type IAvatar } from '~/definitions/IProfile';
import AvatarSuggestion from './AvatarSuggestion';
import log from '~/lib/methods/helpers/log';
import { changeRoomsAvatar, changeUserAvatar, resetUserAvatar } from './submitServices';
import ImagePicker, { type Image } from '~/lib/methods/helpers/ImagePicker/ImagePicker';
import { compareServerVersion } from '~/lib/methods/helpers/compareServerVersion';
import { isImageURL } from '~/lib/methods/helpers/image';
import { useDebounce } from '~/lib/methods/helpers/debounce';
import { ControlledFormTextInput } from '~/containers/TextInput/ControlledFormTextInput';
import { HeaderBackButton } from '~/containers/Header/components/HeaderBackButton';
import { isTwoFactorCancelled } from '~/lib/services/twoFactor/twoFactorCancelled';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';

enum AvatarStateActions {
	CHANGE_AVATAR = 'CHANGE_AVATAR',
	RESET_USER_AVATAR = 'RESET_USER_AVATAR',
	RESET_ROOM_AVATAR = 'RESET_ROOM_AVATAR'
}

interface IReducerAction {
	type: AvatarStateActions;
	payload?: Partial<IState>;
}

interface IState extends IAvatar {
	resetUserAvatar: string;
}

const initialState = {
	data: '',
	url: '',
	contentType: '',
	service: '',
	resetUserAvatar: ''
};

function reducer(state: IState, action: IReducerAction) {
	const { type, payload } = action;
	if (type in AvatarStateActions) {
		return {
			...initialState,
			...payload
		};
	}
	return state;
}

const pickAvatarImage = async (fromCamera: boolean, includeBase64: boolean) => {
	const options = {
		cropping: true,
		compressImageQuality: 0.8,
		freeStyleCropEnabled: true,
		cropperAvoidEmptySpaceAroundImage: false,
		cropperChooseText: I18n.t('Choose'),
		cropperCancelText: I18n.t('Cancel'),
		includeBase64
	};
	const response: Image = fromCamera
		? await ImagePicker.openCamera({ ...options, useFrontCamera: true })
		: await ImagePicker.openPicker(options);
	const dataUri = includeBase64 && response.data ? `data:image/jpeg;base64,${response.data}` : '';
	return { url: response.path, data: dataUri };
};

const ChangeAvatarView = () => {
	const {
		control,
		getValues,
		setValue,
		setError,
		clearErrors,
		formState: { errors }
	} = useForm({
		mode: 'onChange',
		defaultValues: { rawImageUrl: '' }
	});
	const [state, dispatch] = useReducer(reducer, initialState);
	const [saving, setSaving] = useState(false);
	const { colors } = useTheme();
	const { userId, username, server, serverVersion } = useAppSelector(
		state => ({
			userId: getUserSelector(state).id,
			username: getUserSelector(state).username,
			server: state.server.server,
			serverVersion: state.server.version
		}),
		shallowEqual
	);
	const includeBase64ForAvatar = compareServerVersion(serverVersion, 'lowerThan', '8.0.0');
	const [isDirty, setIsDirty] = useState(false);
	const hasSaved = useRef(false);
	const navigation = useNavigation<NativeStackNavigationProp<ChatsStackParamList, 'ChangeAvatarView'>>();
	const { context, titleHeader, room, t } = useRoute<RouteProp<ChatsStackParamList, 'ChangeAvatarView'>>().params;
	const includeBase64InImagePicker = context === 'room' || includeBase64ForAvatar;

	useLayoutEffect(() => {
		navigation.setOptions({
			title: titleHeader || I18n.t('Avatar'),
			headerLeft: () => <HeaderBackButton onPress={() => navigation.goBack()} />
		});
	}, [titleHeader, navigation]);

	usePreventRemove(isDirty, ({ data }) => {
		if (hasSaved.current) {
			navigation.dispatch(data.action);
			return;
		}

		showConfirmationAlert({
			title: I18n.t('Discard_changes'),
			message: I18n.t('Discard_changes_description'),
			confirmationText: I18n.t('Discard'),
			onPress: () => {
				navigation.dispatch(data.action);
			}
		});
	});

	const dispatchAvatar = (action: IReducerAction) => {
		setIsDirty(true);
		dispatch(action);
	};

	const validateImage = useDebounce(async (value: string) => {
		const result = await isImageURL(value);

		if (!result || !value) {
			dispatchAvatar({
				type: AvatarStateActions.CHANGE_AVATAR,
				payload: { url: '', data: '', service: 'url' }
			});
		}
	}, textInputDebounceTime);

	const onChangeText = (value: string) => {
		setValue('rawImageUrl', value);
		validateImage(value);
	};

	const fetchImageFromURL = async () => {
		const { rawImageUrl } = getValues();
		const result = await isImageURL(rawImageUrl);
		if (result) {
			dispatchAvatar({
				type: AvatarStateActions.CHANGE_AVATAR,
				payload: { url: rawImageUrl, data: rawImageUrl, service: 'url' }
			});
			clearErrors();
			return;
		}

		AccessibilityInfo.announceForAccessibility(I18n.t('Invalid_URL'));
		setError('rawImageUrl', { message: I18n.t('Invalid_URL'), type: 'validate' });
	};

	const saveAvatar = async () => {
		const roomId = context === 'room' ? room?.rid : undefined;
		try {
			if (roomId) {
				await changeRoomsAvatar(roomId, state.data);
			} else if (state.url) {
				await changeUserAvatar(state);
			} else if (state.resetUserAvatar) {
				await resetUserAvatar(userId);
			}
			hasSaved.current = true;
			return true;
		} catch (e: any) {
			if (!isTwoFactorCancelled(e)) {
				log(e);
				showErrorAlert(e.message, I18n.t('Oops'));
			}
			return false;
		}
	};

	const submit = async () => {
		setSaving(true);
		const saved = await saveAvatar();
		setSaving(false);
		if (saved) {
			navigation.goBack();
		}
	};

	const pickImage = async (isCam = false) => {
		try {
			const { url, data } = await pickAvatarImage(isCam === true, includeBase64InImagePicker);
			dispatchAvatar({
				type: AvatarStateActions.CHANGE_AVATAR,
				payload: { url, data, service: 'upload' }
			});
		} catch (error: any) {
			if (error?.code !== 'E_PICKER_CANCELLED') {
				log(error);
			}
		}
	};

	const deletingRoomAvatar = context === 'room' && state.data === null;

	return (
		<KeyboardView>
			<SafeAreaView testID='change-avatar-view'>
				<ScrollView
					contentInsetAdjustmentBehavior={nativeHeaderContentInset}
					contentContainerStyle={{ ...sharedStyles.containerScrollView, paddingTop: 32 }}
					testID='change-avatar-view-list'
					{...scrollPersistTaps}>
					<View style={styles.avatarContainer} testID='change-avatar-view-avatar'>
						{deletingRoomAvatar ? (
							<AvatarPresentational
								text={room?.name || state.resetUserAvatar || username}
								avatar={state?.url}
								isStatic={state?.url}
								size={120}
								type={t}
								server={server}
							/>
						) : (
							<Avatar
								text={room?.name || state.resetUserAvatar || username}
								avatar={state?.url}
								isStatic={Boolean(state?.url)}
								size={120}
								type={t}
								rid={room?.rid}
							/>
						)}
					</View>
					{context === 'profile' ? (
						<>
							<ControlledFormTextInput
								control={control}
								name='rawImageUrl'
								label={I18n.t('Avatar_Url')}
								testID='change-avatar-view-avatar-url'
								error={errors.rawImageUrl?.message}
								containerStyle={{ marginBottom: 0 }}
								onChangeText={onChangeText}
							/>
							<Button
								title={I18n.t('Fetch_image_from_URL')}
								type='secondary'
								disabled={saving}
								backgroundColor={colors.buttonBackgroundSecondaryDefault}
								onPress={fetchImageFromURL}
								testID='change-avatar-view-take-a-photo'
								style={{ marginTop: 36, marginBottom: 0 }}
							/>
						</>
					) : null}

					<List.Separator style={styles.separator} />
					{context === 'profile' ? (
						<AvatarSuggestion
							resetAvatar={() =>
								dispatchAvatar({
									type: AvatarStateActions.RESET_USER_AVATAR,
									payload: { resetUserAvatar: `@${username}` }
								})
							}
							username={username}
							onPress={value =>
								dispatchAvatar({
									type: AvatarStateActions.CHANGE_AVATAR,
									payload: value
								})
							}
						/>
					) : null}
					<View style={styles.buttons}>
						<Button
							title={I18n.t('Take_a_photo')}
							type='secondary'
							disabled={saving}
							backgroundColor={colors.buttonBackgroundSecondaryDefault}
							onPress={() => pickImage(true)}
							testID='change-avatar-view-take-a-photo'
							style={styles.containerInput}
						/>
						<Button
							title={I18n.t('Upload_image')}
							type='secondary'
							disabled={saving}
							backgroundColor={colors.buttonBackgroundSecondaryDefault}
							onPress={() => pickImage()}
							testID='change-avatar-view-upload-image'
							style={styles.containerInput}
						/>
						{context === 'room' ? (
							<Button
								title={I18n.t('Delete_image')}
								type='primary'
								disabled={saving}
								backgroundColor={colors.buttonBackgroundDangerDefault}
								onPress={() => dispatchAvatar({ type: AvatarStateActions.RESET_ROOM_AVATAR, payload: { data: null } })}
								testID='change-avatar-view-delete-my-account'
								style={styles.containerInput}
							/>
						) : null}
						<Button
							title={I18n.t('Save')}
							disabled={!isDirty || saving}
							type='primary'
							loading={saving}
							onPress={submit}
							testID='change-avatar-view-submit'
							style={styles.containerInput}
						/>
					</View>
				</ScrollView>
			</SafeAreaView>
		</KeyboardView>
	);
};

export default ChangeAvatarView;
