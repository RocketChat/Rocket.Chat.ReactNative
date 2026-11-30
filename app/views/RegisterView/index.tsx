import { useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Text, type TextInput, View } from 'react-native';
import parse from 'url-parse';
import * as yup from 'yup';
import { yupResolver } from '@hookform/resolvers/yup';
import { useForm, useWatch } from 'react-hook-form';
import { useDispatch, shallowEqual } from 'react-redux';
import { useNavigation, type StaticScreenProps } from '@react-navigation/native';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';

import { loginRequest } from '~/actions/login';
import Button from '~/containers/Button';
import FormContainer, { FormContainerInner } from '~/containers/FormContainer';
import LoginServices from '~/containers/LoginServices';
import { ControlledFormTextInput } from '~/containers/TextInput/ControlledFormTextInput';
import I18n from '~/i18n';
import { outsideHeaderRightLegal } from '~/lib/methods/helpers/navigation';
import { getShowLoginButton } from '~/selectors/login';
import { type OutsideParamList } from '~/stacks/types';
import { useTheme } from '~/theme';
import { showErrorAlert } from '~/lib/methods/helpers/info';
import { isValidEmail } from '~/lib/methods/helpers/isValidEmail';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';
import { events, logEvent } from '~/lib/methods/helpers/log';
import { register } from '~/lib/services/restApi';
import UGCRules from '~/containers/UserGeneratedContentRules';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import PasswordPolicies from '~/containers/PasswordPolicies';
import getCustomFields from '~/lib/methods/getCustomFields';
import useVerifyPassword from '~/lib/hooks/useVerifyPassword';
import CustomFields from '~/containers/CustomFields';
import useParsedCustomFields from '~/lib/hooks/useParsedCustomFields';
import styles from './styles';

type RegisterViewProps = StaticScreenProps<{ title: string; username?: string }>;

const RegisterView = ({ route }: RegisterViewProps) => {
	const navigation = useNavigation<NativeStackNavigationProp<OutsideParamList, 'RegisterView'>>();
	const validationSchema = yup.object().shape({
		name: yup.string().required(`${I18n.t('Field_is_required', { field: I18n.t('Full_name') })}`),
		email: yup
			.string()
			.email(I18n.t('Email_must_be_a_valid_email'))
			.required(`${I18n.t('Field_is_required', { field: I18n.t('Email') })}`),
		username: yup.string().required(`${I18n.t('Field_is_required', { field: I18n.t('Username') })}`),
		password: yup.string().required(I18n.t('Field_is_required', { field: I18n.t('Password') })),
		confirmPassword: yup
			.string()
			.oneOf([yup.ref('password'), null], I18n.t('Passwords_do_not_match'))
			.required(I18n.t('Field_is_required', { field: I18n.t('Confirm_password') }))
	});

	const dispatch = useDispatch();
	const { colors } = useTheme();
	const { Accounts_CustomFields, Site_Url, Accounts_EmailVerification, Accounts_ManuallyApproveNewUsers, showLoginButton } =
		useAppSelector(
			state => ({
				showLoginButton: getShowLoginButton(state),
				Site_Url: state.settings.Site_Url as string,
				Accounts_CustomFields: state.settings.Accounts_CustomFields as string,
				Accounts_EmailVerification: state.settings.Accounts_EmailVerification as boolean,
				Accounts_ManuallyApproveNewUsers: state.settings.Accounts_ManuallyApproveNewUsers as boolean
			}),
			shallowEqual
		);
	const {
		control,
		handleSubmit,
		setFocus,
		setError,
		formState: { isValid, dirtyFields, errors }
	} = useForm({
		mode: 'onChange',
		defaultValues: {
			name: '',
			email: '',
			password: '',
			confirmPassword: '',
			username: ''
		},
		resolver: yupResolver(validationSchema)
	});
	const inputValues = useWatch({ control });
	const { password = '', confirmPassword = '' } = inputValues;
	const { parsedCustomFields } = useParsedCustomFields(Accounts_CustomFields);
	const [customFields, setCustomFields] = useState(() => getCustomFields(parsedCustomFields));
	const [saving, setSaving] = useState(false);
	const { passwordPolicies, isPasswordValid } = useVerifyPassword(password, confirmPassword);
	const customFieldsRef = useRef<{ [key: string]: TextInput | undefined }>({});

	const focusOnCustomFields = () => {
		if (!parsedCustomFields) return;
		const [firstCustomFieldKey] = Object.keys(parsedCustomFields);

		customFieldsRef.current[firstCustomFieldKey]?.focus();
	};

	const login = () => {
		navigation.navigate('LoginView', { title: new parse(Site_Url).hostname });
	};

	const validateDefaultFormInfo = () => {
		const isValid = validationSchema.isValidSync(inputValues);
		if (!parsedCustomFields) {
			return isValid;
		}
		let requiredCheck = true;
		let minLengthCheck = true;
		Object.keys(parsedCustomFields).forEach((key: string) => {
			if (parsedCustomFields[key].required) {
				requiredCheck = requiredCheck && customFields[key] && Boolean(customFields[key].trim());
			}
			const { minLength } = parsedCustomFields[key];
			if (minLength !== undefined && customFields[key]) {
				minLengthCheck = customFields[key]?.length > minLength;
			}
		});
		return isValid && minLengthCheck && requiredCheck;
	};

	const onSubmit = async (data: any) => {
		logEvent(events.REGISTER_DEFAULT_SIGN_UP);

		const { name, email, password, username } = data;

		if (!validateDefaultFormInfo()) {
			return;
		}

		if (!isValidEmail(email)) {
			showErrorAlert(I18n.t('Invalid_email'), I18n.t('Error'));
			return;
		}

		setSaving(true);
		Keyboard.dismiss();

		try {
			const response = await register({ name, email, pass: password, username });

			if (response.success) {
				if (Accounts_EmailVerification) {
					showErrorAlert(I18n.t('Verify_email_desc'), I18n.t('Registration_Succeeded'));
					navigation.goBack();
				} else if (Accounts_ManuallyApproveNewUsers) {
					showErrorAlert(I18n.t('Wait_activation_warning'), I18n.t('Registration_Succeeded'));
					navigation.goBack();
				} else {
					dispatch(loginRequest({ user: email, password }, false, customFields));
				}
			}
		} catch (error: any) {
			if (error.data?.errorType === 'username-invalid') {
				dispatch(loginRequest({ user: email, password }));
			} else if (error.data?.error === 'Username is already in use') {
				setError('username', { message: `${I18n.t('Username_is_already_in_use')}`, type: 'validate' });
				AccessibilityInfo.announceForAccessibility(I18n.t('Username_is_already_in_use'));
			} else if (error.data?.error) {
				logEvent(events.REGISTER_DEFAULT_SIGN_UP_F);
				showErrorAlert(error.data.error, I18n.t('Oops'));
			}
		}
		setSaving(false);
	};

	useLayoutEffect(() => {
		navigation.setOptions({
			title: route?.params?.title,
			...outsideHeaderRightLegal(navigation, 'register-view-more')
		});
	}, [navigation, route?.params?.title]);

	return (
		<FormContainer testID='register-view'>
			<FormContainerInner accessibilityLabel={I18n.t('Sign_Up')}>
				<LoginServices separator />
				<View accessible accessibilityLabel={I18n.t('Sign_Up')}>
					<Text accessible accessibilityLabel={I18n.t('Sign_Up')} style={[styles.title, { color: colors.fontTitlesLabels }]}>
						{I18n.t('Sign_Up')}
					</Text>
				</View>

				<View style={styles.inputs}>
					<ControlledFormTextInput
						required
						control={control}
						name='name'
						label={I18n.t('Full_name')}
						testID='register-view-name'
						textContentType='name'
						autoComplete='name'
						returnKeyType='next'
						error={errors.name?.message}
						containerStyle={styles.inputContainer}
						onSubmitEditing={() => {
							setFocus('username');
						}}
					/>

					<ControlledFormTextInput
						required
						control={control}
						name='username'
						label={I18n.t('Username')}
						testID='register-view-username'
						textContentType='username'
						autoComplete='username'
						returnKeyType='next'
						error={errors.username?.message}
						containerStyle={styles.inputContainer}
						onSubmitEditing={() => {
							setFocus('email');
						}}
					/>

					<ControlledFormTextInput
						required
						control={control}
						name='email'
						label={I18n.t('Email')}
						testID='register-view-email'
						keyboardType='email-address'
						textContentType='emailAddress'
						autoComplete='email'
						returnKeyType='next'
						error={errors.email?.message}
						containerStyle={styles.inputContainer}
						onSubmitEditing={() => {
							setFocus('password');
						}}
					/>

					<ControlledFormTextInput
						name='password'
						control={control}
						testID='register-view-password'
						returnKeyType='next'
						error={errors.confirmPassword?.message}
						required
						label={I18n.t('Password')}
						secureTextEntry={process.env.RUNNING_E2E_TESTS !== 'true'}
						textContentType={isAndroid ? 'newPassword' : undefined}
						autoComplete={isAndroid ? 'password-new' : undefined}
						onSubmitEditing={() => setFocus('confirmPassword')}
						containerStyle={styles.inputContainer}
						showErrorMessage={false}
					/>
					<ControlledFormTextInput
						name='confirmPassword'
						control={control}
						testID='register-view-confirm-password'
						returnKeyType='done'
						required
						textContentType={isAndroid ? 'newPassword' : undefined}
						autoComplete={isAndroid ? 'password-new' : undefined}
						secureTextEntry={process.env.RUNNING_E2E_TESTS !== 'true'}
						error={errors.confirmPassword?.message}
						onSubmitEditing={() => {
							if (parsedCustomFields) {
								focusOnCustomFields();
								return;
							}
							handleSubmit(onSubmit)();
						}}
						containerStyle={styles.inputContainer}
					/>
					<CustomFields
						customFieldsRef={customFieldsRef}
						Accounts_CustomFields={Accounts_CustomFields}
						customFields={customFields}
						onCustomFieldChange={value => setCustomFields(value)}
						onSubmit={handleSubmit(onSubmit)}
					/>
				</View>
				{passwordPolicies ? (
					<PasswordPolicies
						policies={passwordPolicies}
						isDirty={(dirtyFields.password || dirtyFields.confirmPassword) ?? false}
						password={password}
					/>
				) : null}

				<Button
					disabled={!isValid || !isPasswordValid() || !validateDefaultFormInfo()}
					testID='register-view-submit'
					title={I18n.t('Register')}
					type='primary'
					onPress={handleSubmit(onSubmit)}
					loading={saving}
					style={styles.registerButton}
				/>

				{showLoginButton ? (
					<View style={styles.bottomContainer}>
						<Text style={[styles.bottomContainerText, { color: colors.fontSecondaryInfo }]}>
							{I18n.t('Already_have_an_account')}
						</Text>
						<Button title={I18n.t('Login')} type='secondary' onPress={login} style={styles.loginButton} />
					</View>
				) : null}
				<UGCRules />
			</FormContainerInner>
		</FormContainer>
	);
};

export default RegisterView;
