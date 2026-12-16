import { Aes256Gcm, CipherSuite, DhkemP521HkdfSha512, HkdfSha256, HkdfSha512 } from '@hpke/core';
import { XWing } from '@hpke/hybridkem-x-wing';
import { rsaDecrypt, rsaEncrypt, rsaExportKey, rsaGenerateKeys, rsaImportKey, type JWK } from '@rocket.chat/mobile-crypto';

import {
	b64ToBuffer,
	bufferToB64,
	bufferToUtf8,
	decodePrefixedBase64,
	encodePrefixedBase64,
	toString,
	utf8ToBuffer
} from './utils';

type HpkeSuite = 'hpke-p521' | 'hpke-xwing';

const isHpkeSuite = (suite: unknown): suite is HpkeSuite => suite === 'hpke-p521' || suite === 'hpke-xwing';

const getWebCrypto = async () => {
	if (!globalThis.crypto?.subtle) {
		const { getRandomValues, subtle } = await import('react-native-quick-crypto');
		if (globalThis.crypto) {
			Object.defineProperty(globalThis.crypto, 'subtle', { value: subtle, configurable: true });
		} else {
			Object.defineProperty(globalThis, 'crypto', { value: { getRandomValues, subtle }, configurable: true });
		}
	}
	return globalThis.crypto.subtle;
};

const createHpke = async (suite: HpkeSuite) => {
	await getWebCrypto();
	if (suite === 'hpke-p521') {
		return new CipherSuite({ kem: new DhkemP521HkdfSha512(), kdf: new HkdfSha512(), aead: new Aes256Gcm() });
	}

	return new CipherSuite({ kem: new XWing(), kdf: new HkdfSha256(), aead: new Aes256Gcm() });
};

const rsaAlgorithm = { name: 'RSA-OAEP', hash: 'SHA-256' };
const envelopePrefix = 'rc.e2ee.wrap.v1:';
const info = utf8ToBuffer('Rocket.Chat E2EE room key wrap v1');
const context = (roomId: string, keyId: string) => utf8ToBuffer(JSON.stringify([roomId, keyId]));

type HpkeKey = {
	suite: HpkeSuite;
	hpke: Awaited<ReturnType<typeof createHpke>>;
	key: CryptoKey;
};

type Rsa4096Key = { suite: 'rsa-4096'; key: CryptoKey };
export type RoomWrapKey = string | Rsa4096Key | HpkeKey;

export const importAccountKey = async (serialized: unknown, isPublic: boolean): Promise<RoomWrapKey> => {
	if (typeof serialized !== 'object' || serialized === null) {
		throw new Error('Invalid E2EE account key');
	}

	if ('suite' in serialized) {
		if (!isHpkeSuite(serialized.suite) || !('key' in serialized) || typeof serialized.key !== 'string') {
			throw new Error('Invalid HPKE account key');
		}
		const { suite, key } = serialized;
		const hpke = await createHpke(suite);
		return { suite, hpke, key: await hpke.kem.importKey('raw', b64ToBuffer(key), isPublic) };
	}

	const jwk = serialized as JWK;
	if (jwk.n && b64ToBuffer(jwk.n).byteLength === 512) {
		const subtle = await getWebCrypto();
		const key = await subtle.importKey('jwk', jwk, rsaAlgorithm, false, [isPublic ? 'encrypt' : 'decrypt']);
		if (!('modulusLength' in key.algorithm) || key.algorithm.modulusLength !== 4096) {
			throw new Error('Invalid RSA-4096 account key');
		}
		return { suite: 'rsa-4096', key };
	}
	return rsaImportKey(jwk);
};

export const generateAccountKeys = async (suite: unknown = 'rsa-2048') => {
	if (suite === 'rsa-2048') {
		const keys = await rsaGenerateKeys(2048);
		return { publicKey: await rsaExportKey(keys.public), privateKey: await rsaExportKey(keys.private) };
	}
	if (suite === 'rsa-4096') {
		const subtle = await getWebCrypto();
		const keys = await subtle.generateKey(
			{ ...rsaAlgorithm, modulusLength: 4096, publicExponent: new Uint8Array([0x01, 0x00, 0x01]) },
			true,
			['encrypt', 'decrypt']
		);
		if (!('publicKey' in keys)) {
			throw new Error('Expected an RSA key pair');
		}
		return {
			publicKey: await subtle.exportKey('jwk', keys.publicKey),
			privateKey: await subtle.exportKey('jwk', keys.privateKey)
		};
	}
	if (!isHpkeSuite(suite)) {
		throw new Error('Unsupported E2EE key wrapping suite');
	}

	const hpke = await createHpke(suite);
	const { publicKey, privateKey } = await hpke.kem.generateKeyPair();
	return {
		publicKey: { suite, key: bufferToB64(await hpke.kem.serializePublicKey(publicKey)) },
		privateKey: { suite, key: bufferToB64(await hpke.kem.serializePrivateKey(privateKey)) }
	};
};

export const wrapRoomKey = async (recipient: RoomWrapKey, roomId: string, keyId: string, plaintext: string): Promise<string> => {
	if (typeof recipient === 'string') {
		const encrypted = await rsaEncrypt(plaintext, recipient);
		return encodePrefixedBase64(keyId, b64ToBuffer(encrypted));
	}
	if (recipient.suite === 'rsa-4096') {
		const subtle = await getWebCrypto();
		const encrypted = await subtle.encrypt(
			{ name: rsaAlgorithm.name, label: context(roomId, keyId) },
			recipient.key,
			utf8ToBuffer(plaintext)
		);
		return envelopePrefix + JSON.stringify(['rsa-4096', keyId, bufferToB64(encrypted)]);
	}

	const { enc, ct } = await recipient.hpke.seal(
		{ recipientPublicKey: recipient.key, info },
		utf8ToBuffer(plaintext),
		context(roomId, keyId)
	);
	return envelopePrefix + JSON.stringify([recipient.suite, keyId, bufferToB64(enc), bufferToB64(ct)]);
};

export const unwrapRoomKey = async (
	recipient: RoomWrapKey,
	roomId: string,
	wrapped: string,
	expectedKeyId?: string
): Promise<[keyId: string, plaintext: string]> => {
	if (!wrapped.startsWith(envelopePrefix)) {
		if (typeof recipient !== 'string') {
			throw new Error('Unexpected legacy E2EE room key');
		}
		const [keyId, data] = decodePrefixedBase64(wrapped);
		if (expectedKeyId && keyId !== expectedKeyId) {
			throw new Error('Unexpected E2EE room key ID');
		}
		return [keyId, toString(await rsaDecrypt(bufferToB64(data), recipient))];
	}

	const envelope: unknown = JSON.parse(wrapped.slice(envelopePrefix.length));
	if (!Array.isArray(envelope) || typeof recipient === 'string') {
		throw new Error('Invalid E2EE room key envelope');
	}
	const [suite, keyId, data, ciphertext]: unknown[] = envelope;
	if (suite !== recipient.suite || typeof keyId !== 'string' || !keyId || typeof data !== 'string') {
		throw new Error('Invalid E2EE room key envelope');
	}
	if (expectedKeyId && keyId !== expectedKeyId) {
		throw new Error('Unexpected E2EE room key ID');
	}

	if (recipient.suite === 'rsa-4096' && envelope.length === 3) {
		const subtle = await getWebCrypto();
		const plaintext = await subtle.decrypt(
			{ name: rsaAlgorithm.name, label: context(roomId, keyId) },
			recipient.key,
			b64ToBuffer(data)
		);
		return [keyId, bufferToUtf8(plaintext)];
	}
	if (recipient.suite !== 'rsa-4096' && envelope.length === 4 && typeof ciphertext === 'string') {
		const plaintext = await recipient.hpke.open(
			{ recipientKey: recipient.key, info, enc: b64ToBuffer(data) },
			b64ToBuffer(ciphertext),
			context(roomId, keyId)
		);
		return [keyId, bufferToUtf8(plaintext)];
	}
	throw new Error('Invalid E2EE room key envelope');
};
