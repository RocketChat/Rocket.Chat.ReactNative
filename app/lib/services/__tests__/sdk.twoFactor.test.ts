import sdk from '../sdk';
import { twoFactor } from '../twoFactor/twoFactor';
import { TwoFactorCancelledError } from '../twoFactor/twoFactorCancelled';

const mockServerPost = jest.fn();
const mockServerMethodCall = jest.fn();

jest.mock('@rocket.chat/sdk', () => ({
	Rocketchat: jest.fn().mockImplementation(() => ({ post: mockServerPost, methodCall: mockServerMethodCall }))
}));

jest.mock('../twoFactor/twoFactor', () => ({ twoFactor: jest.fn() }));

jest.mock('~/lib/store/auxStore', () => ({ store: { getState: jest.fn() } }));

const mockedTwoFactor = jest.mocked(twoFactor);
const twoFactorCode = { twoFactorCode: '123456', twoFactorMethod: 'email' };

const restTotpError = (errorType: string) => ({ data: { errorType, details: { method: 'email' } } });
const methodCallResponse = (body: object) => ({ message: JSON.stringify(body) });

beforeEach(() => {
	jest.clearAllMocks();
	sdk.initialize('https://open.rocket.chat');
});

describe('sdk.post', () => {
	it('resolves the server result', async () => {
		mockServerPost.mockResolvedValueOnce({ success: true });

		await expect(sdk.post('channels.join', { roomId: 'rid', joinCode: null })).resolves.toEqual({ success: true });
	});

	it('rejects with the server error when it is not a 2FA challenge', async () => {
		const serverError = { data: { errorType: 'error-not-allowed' } };
		mockServerPost.mockRejectedValueOnce(serverError);

		await expect(sdk.post('channels.join', { roomId: 'rid', joinCode: null })).rejects.toBe(serverError);
		expect(mockedTwoFactor).not.toHaveBeenCalled();
	});

	it('asks for the 2FA code and retries the request when the server requires it', async () => {
		mockServerPost.mockRejectedValueOnce(restTotpError('totp-required')).mockResolvedValueOnce({ success: true });
		mockedTwoFactor.mockResolvedValueOnce(twoFactorCode);

		await expect(sdk.post('channels.join', { roomId: 'rid', joinCode: null })).resolves.toEqual({ success: true });
		expect(mockedTwoFactor).toHaveBeenCalledWith({ method: 'email', invalid: false });
		expect(mockServerPost).toHaveBeenCalledTimes(2);
	});

	it('rejects with the cancellation when the user dismisses the 2FA prompt', async () => {
		const cancelled = new TwoFactorCancelledError();
		mockServerPost.mockRejectedValueOnce(restTotpError('totp-invalid'));
		mockedTwoFactor.mockRejectedValueOnce(cancelled);

		await expect(sdk.post('channels.join', { roomId: 'rid', joinCode: null })).rejects.toBe(cancelled);
		expect(mockedTwoFactor).toHaveBeenCalledWith({ method: 'email', invalid: true });
		expect(mockServerPost).toHaveBeenCalledTimes(1);
	});

	it('rejects with the retry error when the request fails again after 2FA', async () => {
		const retryError = { data: { errorType: 'error-not-allowed' } };
		mockServerPost.mockRejectedValueOnce(restTotpError('totp-required')).mockRejectedValueOnce(retryError);
		mockedTwoFactor.mockResolvedValueOnce(twoFactorCode);

		await expect(sdk.post('channels.join', { roomId: 'rid', joinCode: null })).rejects.toBe(retryError);
	});

	describe('method calls over REST', () => {
		const endpoint = 'method.call/getUsersOfRoom' as Parameters<typeof sdk.post>[0];

		it('resolves the result unwrapped from the method response', async () => {
			mockServerPost.mockResolvedValueOnce(methodCallResponse({ result: { total: 2 } }));

			await expect(sdk.post(endpoint, {} as never)).resolves.toEqual({ total: 2 });
		});

		it('rejects with the method error carried in the response', async () => {
			const methodError = { error: 'error-invalid-room' };
			mockServerPost.mockResolvedValueOnce(methodCallResponse({ error: methodError }));

			await expect(sdk.post(endpoint, {} as never)).rejects.toEqual(methodError);
		});

		it('asks for the 2FA code with the method error details and retries', async () => {
			mockServerPost
				.mockResolvedValueOnce(methodCallResponse({ error: { error: 'totp-invalid', details: { method: 'totp' } } }))
				.mockResolvedValueOnce(methodCallResponse({ result: { total: 2 } }));
			mockedTwoFactor.mockResolvedValueOnce(twoFactorCode);

			await expect(sdk.post(endpoint, {} as never)).resolves.toEqual({ total: 2 });
			expect(mockedTwoFactor).toHaveBeenCalledWith({ method: 'totp', invalid: true });
		});
	});
});

describe('sdk.methodCall', () => {
	it('resolves the server result', async () => {
		mockServerMethodCall.mockResolvedValueOnce('done');

		await expect(sdk.methodCall('readMessages', 'rid')).resolves.toBe('done');
		expect(mockServerMethodCall).toHaveBeenCalledWith('readMessages', 'rid');
	});

	it('rejects with the server error when it is not a 2FA challenge', async () => {
		const serverError = { error: 'error-not-allowed' };
		mockServerMethodCall.mockRejectedValueOnce(serverError);

		await expect(sdk.methodCall('readMessages', 'rid')).rejects.toBe(serverError);
		expect(mockedTwoFactor).not.toHaveBeenCalled();
	});

	it('retries with the 2FA code as the trailing argument, then stops sending it', async () => {
		mockServerMethodCall
			.mockRejectedValueOnce({ error: 'totp-required', details: { method: 'email' } })
			.mockResolvedValueOnce('done')
			.mockResolvedValueOnce('done again');
		mockedTwoFactor.mockResolvedValueOnce(twoFactorCode);

		await expect(sdk.methodCall('readMessages', 'rid')).resolves.toBe('done');
		expect(mockedTwoFactor).toHaveBeenCalledWith({ method: 'email', invalid: false });
		expect(mockServerMethodCall).toHaveBeenNthCalledWith(2, 'readMessages', 'rid', twoFactorCode);

		await sdk.methodCall('readMessages', 'rid');
		expect(mockServerMethodCall).toHaveBeenNthCalledWith(3, 'readMessages', 'rid');
	});

	it('rejects with the cancellation when the user dismisses the 2FA prompt', async () => {
		const cancelled = new TwoFactorCancelledError();
		mockServerMethodCall.mockRejectedValueOnce({ error: 'totp-invalid', details: { method: 'email' } });
		mockedTwoFactor.mockRejectedValueOnce(cancelled);

		await expect(sdk.methodCall('readMessages', 'rid')).rejects.toBe(cancelled);
		expect(mockedTwoFactor).toHaveBeenCalledWith({ method: 'email', invalid: true });
	});
});
