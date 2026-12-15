import { generateAccountKeys, importAccountKey, unwrapRoomKey, wrapRoomKey } from '../roomKeyWrap';
import webVectors from './webRoomKeyWrapVectors.json';

jest.mock('@rocket.chat/mobile-crypto', () => ({ rsaImportKey: jest.fn() }));
jest.mock('react-native-quick-crypto', () => jest.requireActual('node:crypto').webcrypto);
jest.mock('../../store/auxStore', () => ({ store: { getState: jest.fn() } }));

const roomKey = '{"kty":"oct","alg":"A256GCM","k":"dGVzdA"}';

describe('room key wrapping', () => {
	it.each(webVectors)('opens a $suite room key produced by the web client', async ({ privateKey, data }) => {
		const recipient = await importAccountKey(privateKey, false);

		await expect(unwrapRoomKey(recipient, 'room1', data, 'kid1')).resolves.toEqual(['kid1', roomKey]);
		await expect(unwrapRoomKey(recipient, 'other-room', data, 'kid1')).rejects.toThrow();
		await expect(unwrapRoomKey(recipient, 'room1', data, 'later-key')).rejects.toThrow('Unexpected E2EE room key ID');
	});

	it.each(['rsa-4096', 'hpke-p521', 'hpke-xwing'])(
		'restores %s account keys and binds new wraps to the room and key IDs',
		async suite => {
			const { publicKey, privateKey } = await generateAccountKeys(suite);
			const recipient = await importAccountKey(publicKey, true);
			const data = await wrapRoomKey(recipient, 'room1', 'kid1', roomKey);
			const reader = await importAccountKey(privateKey, false);

			await expect(unwrapRoomKey(reader, 'room1', data, 'kid1')).resolves.toEqual(['kid1', roomKey]);
			await expect(unwrapRoomKey(reader, 'room1', data.replace('kid1', 'kid2'), 'kid2')).rejects.toThrow();
			await expect(unwrapRoomKey(reader, 'room1', data.replace(suite, 'unknown-suite'), 'kid1')).rejects.toThrow();
		},
		15000
	);
});
