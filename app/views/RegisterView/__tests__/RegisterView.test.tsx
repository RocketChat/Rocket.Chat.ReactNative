import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { addSettings, clearSettings } from '~/actions/settings';
import { register } from '~/lib/services/restApi';
import { createMockedStore } from '~/reducers/mockedStore';
import RegisterView from '..';

const mockNavigation = { navigate: jest.fn(), setOptions: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({
	...jest.requireActual('@react-navigation/native'),
	useNavigation: () => mockNavigation
}));
jest.mock('~/lib/services/restApi', () => ({ register: jest.fn() }));
jest.mock('~/lib/services/voip/MediaSessionInstance', () => ({ mediaSessionInstance: {} }));

const GENERAL_ERROR = 'There was an error while creating account!';

const VALID_FORM = {
	'register-view-name': 'Ada Lovelace',
	'register-view-username': 'ada',
	'register-view-email': 'ada@example.com',
	'register-view-password': 'a-long-password',
	'register-view-confirm-password': 'a-long-password'
};

const store = createMockedStore();
const route = { params: { title: 'Workspace' } } as Parameters<typeof RegisterView>[0]['route'];

const renderValidForm = async (customFields: Record<string, object> = {}) => {
	store.dispatch(clearSettings());
	store.dispatch(addSettings({ Accounts_CustomFields: JSON.stringify(customFields) }));
	render(
		<Provider store={store}>
			<RegisterView route={route} />
		</Provider>
	);
	for (const [testID, value] of Object.entries(VALID_FORM)) {
		await act(() => fireEvent.changeText(screen.getByTestId(testID), value));
	}
};

const typeCustomField = (label: string, value: string) =>
	fireEvent.changeText(screen.getByLabelText(new RegExp(`^${label}`)), value);

const registerButton = () => screen.getByTestId('register-view-submit');

const submitWithFailure = async (failure: unknown) => {
	jest.mocked(register).mockRejectedValue(failure);
	await renderValidForm();
	await act(() => fireEvent.press(registerButton()));
	await waitFor(() => expect(register).toHaveBeenCalled());
};

describe('RegisterView', () => {
	const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

	beforeEach(() => {
		jest.clearAllMocks();
	});

	describe('custom field minimum length', () => {
		it('accepts a value with exactly the minimum length', async () => {
			await renderValidForm({ badge: { type: 'text', required: true, minLength: 5 } });

			typeCustomField('badge', '1234');
			expect(registerButton()).toBeDisabled();

			typeCustomField('badge', '12345');
			expect(registerButton()).toBeEnabled();
		});

		it('refuses a short field followed by a long enough one', async () => {
			await renderValidForm({ badge: { type: 'text', minLength: 5 }, team: { type: 'text', minLength: 2 } });

			typeCustomField('badge', '1');
			typeCustomField('team', '1234');

			expect(registerButton()).toBeDisabled();
		});

		it('does not count surrounding spaces, as the server trims them', async () => {
			await renderValidForm({ badge: { type: 'text', minLength: 5 } });

			typeCustomField('badge', ' 1234 ');

			expect(registerButton()).toBeDisabled();
		});

		it('leaves an empty optional field out of the check', async () => {
			await renderValidForm({ badge: { type: 'text', minLength: 5 } });

			expect(registerButton()).toBeEnabled();
		});

		it('checks a number set as the default value by its digits', async () => {
			await renderValidForm({ badge: { type: 'text', defaultValue: 12345, minLength: 5 } });

			expect(registerButton()).toBeEnabled();
		});

		it('refuses an empty required field without a minimum length', async () => {
			await renderValidForm({ badge: { type: 'text', required: true } });

			expect(registerButton()).toBeDisabled();
		});
	});

	describe('failed sign-up', () => {
		it('shows a general error and keeps the form when the server never answers', async () => {
			await submitWithFailure(new TypeError('Network request failed'));

			expect(alert).toHaveBeenCalledWith('Oops!', GENERAL_ERROR, expect.anything(), expect.anything());
			for (const [testID, value] of Object.entries(VALID_FORM)) {
				expect(screen.getByTestId(testID)).toHaveProp('value', value);
			}
			expect(registerButton()).toBeEnabled();
		});

		it('shows a general error when the server answers without a reason', async () => {
			await submitWithFailure({ status: 500, data: { success: false } });

			expect(alert).toHaveBeenCalledWith('Oops!', GENERAL_ERROR, expect.anything(), expect.anything());
		});

		it('shows the reason the server gives', async () => {
			await submitWithFailure({ status: 400, data: { success: false, error: 'Email already exists.' } });

			expect(alert).toHaveBeenCalledTimes(1);
			expect(alert).toHaveBeenCalledWith('Oops!', 'Email already exists.', expect.anything(), expect.anything());
		});

		it('marks the username field when the username is taken', async () => {
			await submitWithFailure({ status: 400, data: { success: false, error: 'Username is already in use' } });

			expect(await screen.findByText('Username is already in use.')).toBeOnTheScreen();
			expect(alert).not.toHaveBeenCalled();
		});

		it('signs in to choose another username when the server created the account without one', async () => {
			const dispatch = jest.spyOn(store, 'dispatch');
			await submitWithFailure({ status: 400, data: { success: false, errorType: 'username-invalid' } });

			expect(dispatch).toHaveBeenCalledWith(
				expect.objectContaining({
					type: 'LOGIN_REQUEST',
					credentials: { user: 'ada@example.com', password: 'a-long-password' }
				})
			);
			expect(alert).not.toHaveBeenCalled();
		});
	});
});
