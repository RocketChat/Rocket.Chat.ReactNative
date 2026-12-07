import sdk from '../sdk';
import { recoverSocket } from '../socketHealth';
import { buildConnectedDriver } from '~/lib/testUtils/sdkIntegration';
import type { IMockSdk, IMockSdkDriver, MockConnection } from '~/lib/testUtils/sdkIntegration';
import type * as SdkIntegration from '~/lib/testUtils/sdkIntegration';

const mockConnections: MockConnection[] = [];

jest.mock('universal-websocket-client', () =>
	jest.fn().mockImplementation(() => {
		const sdkIntegration = jest.requireActual<typeof SdkIntegration>('~/lib/testUtils/sdkIntegration');
		return new sdkIntegration.MockConnection(mockConnections);
	})
);

jest.mock('../sdk', () => {
	const sdkIntegration = jest.requireActual<typeof SdkIntegration>('~/lib/testUtils/sdkIntegration');
	return { __esModule: true, default: sdkIntegration.makeSdkMock() };
});

const sdkMock = sdk as unknown as IMockSdk;

const USER_ID = 'user-id';

describe('socket health against a driver from the shared harness', () => {
	let driver: IMockSdkDriver;
	let probe: jest.SpyInstance<Promise<boolean>, [number?]>;
	let reopenNow: jest.SpyInstance<Promise<void>, []>;

	beforeEach(async () => {
		jest.clearAllMocks();
		jest.useFakeTimers();
		mockConnections.length = 0;
		driver = await buildConnectedDriver(mockConnections, USER_ID);
		probe = jest.spyOn(driver, 'probe').mockResolvedValue(true);
		reopenNow = jest.spyOn(driver, 'reopenNow').mockResolvedValue();
		sdkMock.setClient({ driver });
	});

	afterEach(() => {
		if (driver.socket.pingTimeout) clearTimeout(driver.socket.pingTimeout);
		if (driver.socket.openTimeout) clearTimeout(driver.socket.openTimeout);
		jest.useRealTimers();
	});

	describe('recoverSocket', () => {
		it('reports no-socket when the driver handle is missing', async () => {
			sdkMock.setClient({});
			await expect(recoverSocket()).resolves.toBe('no-socket');
			expect(probe).not.toHaveBeenCalled();
			expect(reopenNow).not.toHaveBeenCalled();
		});

		it('rejects when the round trip throws', async () => {
			probe.mockRejectedValue(new Error('round trip failed'));
			await expect(recoverSocket()).rejects.toThrow('round trip failed');
		});

		it('shares one in-flight recovery between overlapping callers', async () => {
			const outcomes = await Promise.all([recoverSocket(), recoverSocket()]);
			expect(outcomes).toEqual(['confirmed-alive', 'confirmed-alive']);
			expect(probe).toHaveBeenCalledTimes(1);
		});

		it('starts a fresh recovery after the shared one settles', async () => {
			await recoverSocket();
			await recoverSocket();
			expect(probe).toHaveBeenCalledTimes(2);
		});

		it('abandons the aborted caller while the shared recovery runs on', async () => {
			let answerRoundTrip: (alive: boolean) => void = () => {};
			probe.mockImplementation(() => new Promise<boolean>(resolve => (answerRoundTrip = resolve)));

			const controller = new AbortController();
			const aborted = recoverSocket({ abortSignal: controller.signal });
			const other = recoverSocket();

			controller.abort();
			await expect(aborted).resolves.toBe('abandoned');

			answerRoundTrip(true);
			await expect(other).resolves.toBe('confirmed-alive');
			expect(probe).toHaveBeenCalledTimes(1);
		});

		it('abandons a pre-aborted caller without touching the socket', async () => {
			const controller = new AbortController();
			controller.abort();

			await expect(recoverSocket({ abortSignal: controller.signal })).resolves.toBe('abandoned');
			expect(probe).not.toHaveBeenCalled();
			expect(reopenNow).not.toHaveBeenCalled();
		});
	});
});
