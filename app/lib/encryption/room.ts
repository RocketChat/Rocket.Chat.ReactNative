import EJSON from 'ejson';
import { Base64 } from 'js-base64';
import parse from 'url-parse';
import { sha256 } from 'js-sha256';
import {
	randomBytes,
	aesEncrypt,
	calculateFileChecksum,
	aesDecrypt,
	aesGcmEncrypt,
	aesGcmDecrypt,
	randomUuid
} from '@rocket.chat/mobile-crypto';

import getSingleMessage from '../methods/getSingleMessage';
import type { IAttachment, IServerAttachment } from '~/definitions/IAttachment';
import type { IMessage } from '~/definitions/IMessage';
import type { TSendFileMessageFileInfo } from '~/definitions/IUpload';
import type { TSubscriptionModel, ISubscription } from '~/definitions/ISubscription';
import Deferred from './helpers/deferred';
import { compareServerVersion } from '../methods/helpers/compareServerVersion';
import { debounce } from '../methods/helpers/debounce';
import log from '../methods/helpers/log';
import UserPreferences from '../methods/userPreferences';
import {
	b64ToBuffer,
	bufferToB64,
	bufferToB64URI,
	bufferToUtf8,
	getE2EEMentions,
	encryptAESCTR,
	exportAESCTR,
	generateAESCTRKey,
	getFileExtension,
	joinVectorData,
	splitVectorData,
	utf8ToBuffer,
	bufferToHex
} from './utils';
import { E2E_MESSAGE_TYPE, E2E_STATUS } from '../constants/keys';
import {
	e2eRejectSuggestedGroupKey,
	e2eAcceptSuggestedGroupKey,
	e2eSetRoomKeyID,
	e2eRequestRoomKey,
	e2eGetUsersOfRoomWithoutKey,
	provideUsersSuggestedGroupKeys,
	e2eUpdateGroupKey
} from '../services/restApi';
import { getMessageUrlRegex } from './helpers/getMessageUrlRegex';
import { mapMessageFromAPI } from './helpers/mapMessageFromApi';
import { mapMessageFromDB } from './helpers/mapMessageFromDB';
import { createQuoteAttachment } from './helpers/createQuoteAttachment';
import { getSubscriptionByRoomId } from '../database/services/Subscription';
import { getMessageById } from '../database/services/Message';
import { type IEncryption, type TEncryptFileResult, type TGetContent } from './definitions';
import { store } from '../store/auxStore';
import { importAccountKey, unwrapRoomKey, wrapRoomKey, type RoomWrapKey } from './roomKeyWrap';

type TAlgorithm = 'A128CBC' | 'A256GCM' | '';
type PendingCreatorKey = { keyId: string; wrapped: string; published: boolean };

type OldRoomKey = Omit<NonNullable<ISubscription['oldRoomKeys']>[number], 'E2EKey'> & { E2EKey?: string };

export default class EncryptionRoom {
	ready: boolean;
	roomId: string;
	userId: string;
	establishing: boolean;
	readyPromise: Deferred;
	sessionKeyExportedString: string;
	keyID: string;
	algorithm: TAlgorithm;
	roomKey: ArrayBuffer;
	subscription: TSubscriptionModel | null;
	encryption: IEncryption;

	private readonly pendingRoomKeyStorageId: string;
	private pendingRoomKey?: PendingCreatorKey;

	constructor(roomId: string, userId: string, encryption: IEncryption) {
		this.ready = false;
		this.roomId = roomId;
		this.userId = userId;
		this.encryption = encryption;
		this.pendingRoomKeyStorageId = `e2e-pending-room-key:${JSON.stringify([store.getState().server.server, userId, roomId])}`;
		this.establishing = false;
		this.keyID = '';
		this.algorithm = '';
		this.sessionKeyExportedString = '';
		this.roomKey = new ArrayBuffer(0);
		this.readyPromise = this.createReadyPromise();
		this.subscription = null;
	}

	createReadyPromise = () => {
		const readyPromise = new Deferred();
		readyPromise.then(
			() => {
				this.ready = true;
				this.establishing = false;
			},
			() => {}
		);
		return readyPromise;
	};

	failHandshake = () => {
		this.establishing = false;
		this.readyPromise.reject();
		this.readyPromise = this.createReadyPromise();
	};

	// Initialize the E2E room
	handshake = async () => {
		// If it's already ready we don't need to handshake again
		if (this.ready) {
			return;
		}

		// If it's already establishing
		if (this.establishing) {
			// Return the ready promise to wait this client ready
			return this.readyPromise;
		}

		if (!this.subscription) {
			this.subscription = await getSubscriptionByRoomId(this.roomId);
			if (!this.subscription || !this.subscription.encrypted) {
				return;
			}
		}

		// Redundant check to avoid multiple handshakes, because of the async sub fetch
		if (this.establishing) {
			return this.readyPromise;
		}

		// Check if we have the user's private key to decrypt room keys
		if (!this.encryption.privateKey) {
			// User hasn't entered E2E password yet
			// Room will remain not ready until password is entered
			return;
		}

		const { E2EKey, e2eKeyId, E2ESuggestedKey } = this.subscription;
		this.loadPendingRoomKey(e2eKeyId);
		this.establishing = true;
		if (E2ESuggestedKey) {
			try {
				const { keyID, roomKey, sessionKeyExportedString, algorithm } = await this.importRoomKey(
					E2ESuggestedKey,
					this.encryption.privateKey,
					e2eKeyId
				);
				this.keyID = keyID;
				this.roomKey = roomKey;
				this.sessionKeyExportedString = sessionKeyExportedString;
				this.algorithm = algorithm;
				try {
					await e2eAcceptSuggestedGroupKey(this.roomId);
					this.clearPendingRoomKey();
					this.readyPromise.resolve();
					this.encryption.deleteRoomInstance(this.roomId);
					return;
				} catch (error) {
					await e2eRejectSuggestedGroupKey(this.roomId);
				}
			} catch (e) {
				log(e);
			}
		}

		// If this room has a E2EKey, we import it
		if (E2EKey) {
			try {
				const { keyID, roomKey, sessionKeyExportedString, algorithm } = await this.importRoomKey(
					E2EKey,
					this.encryption.privateKey,
					e2eKeyId
				);
				this.keyID = keyID;
				this.roomKey = roomKey;
				this.sessionKeyExportedString = sessionKeyExportedString;
				this.algorithm = algorithm;
				this.clearPendingRoomKey();
				this.readyPromise.resolve();
				return;
			} catch (error) {
				log(error);
				// Fall through to try other options
			}
		}

		if (await this.tryCreateRoomKey(e2eKeyId)) {
			return;
		}

		if (!this.pendingRoomKey) {
			this.requestRoomKey(e2eKeyId);
		}
		this.failHandshake();
	};

	private async tryCreateRoomKey(currentKeyId: string | undefined): Promise<boolean> {
		if (currentKeyId && !this.pendingRoomKey) {
			return false;
		}

		try {
			await this.createRoomKey();
		} catch (error) {
			log(error);
			return false;
		}

		this.readyPromise.resolve();
		this.encryption.deleteRoomInstance(this.roomId);
		return true;
	}

	importRoomKey = async (
		E2EKey: string,
		privateKey: RoomWrapKey,
		expectedKeyId?: string
	): Promise<{ sessionKeyExportedString: string; roomKey: ArrayBuffer; keyID: string; algorithm: TAlgorithm }> => {
		const [keyID, sessionKeyExportedString] = await unwrapRoomKey(privateKey, this.roomId, E2EKey, expectedKeyId);
		const parsedKey = EJSON.parse(sessionKeyExportedString);
		return {
			sessionKeyExportedString,
			roomKey: b64ToBuffer(parsedKey.k),
			keyID,
			algorithm: parsedKey.alg
		};
	};

	hasSessionKey = () => !!this.sessionKeyExportedString;

	createNewRoomKey = async () => {
		const { version } = store.getState().server;
		// v2
		if (compareServerVersion(version, 'greaterThanOrEqualTo', '7.13.0')) {
			this.roomKey = b64ToBuffer(await randomBytes(32));
			// Web Crypto format of a Secret Key
			const sessionKeyExported = {
				// Type of Secret Key
				kty: 'oct',
				// Algorithm
				alg: 'A256GCM',
				// Base64URI encoded array of bytes
				k: bufferToB64URI(this.roomKey),
				// Specific Web Crypto properties
				ext: true,
				key_ops: ['encrypt', 'decrypt']
			};
			this.keyID = await randomUuid();
			this.sessionKeyExportedString = EJSON.stringify(sessionKeyExported);
			this.algorithm = 'A256GCM';
			return;
		}

		// v1
		this.roomKey = b64ToBuffer(await randomBytes(16));
		// Web Crypto format of a Secret Key
		const sessionKeyExported = {
			// Type of Secret Key
			kty: 'oct',
			// Algorithm
			alg: 'A128CBC',
			// Base64URI encoded array of bytes
			k: bufferToB64URI(this.roomKey),
			// Specific Web Crypto properties
			ext: true,
			key_ops: ['encrypt', 'decrypt']
		};

		this.sessionKeyExportedString = EJSON.stringify(sessionKeyExported);
		this.algorithm = 'A128CBC';

		if (compareServerVersion(version, 'greaterThanOrEqualTo', '7.0.0')) {
			this.keyID = (await sha256(this.sessionKeyExportedString as string)).slice(0, 12);
		} else {
			this.keyID = Base64.encode(this.sessionKeyExportedString as string).slice(0, 12);
		}
	};

	private loadPendingRoomKey(currentKeyId: string | undefined) {
		const stored = this.pendingRoomKey ?? UserPreferences.getMap(this.pendingRoomKeyStorageId);
		if (
			!stored ||
			typeof stored !== 'object' ||
			!('keyId' in stored) ||
			typeof stored.keyId !== 'string' ||
			!('wrapped' in stored) ||
			typeof stored.wrapped !== 'string' ||
			!('published' in stored) ||
			typeof stored.published !== 'boolean'
		) {
			return;
		}

		if (currentKeyId && currentKeyId !== stored.keyId) {
			this.clearPendingRoomKey();
			this.keyID = '';
			this.sessionKeyExportedString = '';
			this.roomKey = new ArrayBuffer(0);
			this.algorithm = '';
			return;
		}

		this.pendingRoomKey = { keyId: stored.keyId, wrapped: stored.wrapped, published: stored.published };
	}

	private savePendingRoomKey(pending: PendingCreatorKey) {
		UserPreferences.setMap(this.pendingRoomKeyStorageId, pending);
		this.pendingRoomKey = pending;
		return pending;
	}

	private clearPendingRoomKey() {
		if (this.pendingRoomKey) {
			UserPreferences.removeItem(this.pendingRoomKeyStorageId);
			this.pendingRoomKey = undefined;
		}
	}

	createRoomKey = async () => {
		let pending = this.pendingRoomKey;
		if (!pending) {
			await this.createNewRoomKey();
			const { publicKey } = this.encryption;
			const myKey = publicKey && (await this.encryptRoomKeyForUser(publicKey));
			if (!myKey) {
				throw new Error('Failed to wrap the room key for its creator');
			}
			pending = this.savePendingRoomKey({ keyId: this.keyID, wrapped: myKey, published: false });
		}

		if (this.keyID !== pending.keyId) {
			if (!this.encryption.privateKey) {
				throw new Error('Private key not found');
			}
			const { roomKey, sessionKeyExportedString, keyID, algorithm } = await this.importRoomKey(
				pending.wrapped,
				this.encryption.privateKey,
				pending.keyId
			);
			this.roomKey = roomKey;
			this.sessionKeyExportedString = sessionKeyExportedString;
			this.keyID = keyID;
			this.algorithm = algorithm;
		}

		if (!pending.published) {
			if (this.subscription?.e2eKeyId !== pending.keyId) {
				await e2eSetRoomKeyID(this.roomId, pending.keyId);
			}
			this.savePendingRoomKey({ ...pending, published: true });
		}
		await e2eUpdateGroupKey(this.userId, this.roomId, pending.wrapped);
		this.clearPendingRoomKey();
		await this.encryptKeyForOtherParticipants();
	};

	async resetRoomKey() {
		if (!this.encryption.publicKey) {
			console.log('Public key not found');
			return;
		}
		try {
			await this.createNewRoomKey();
			const e2eKey = await this.encryptRoomKeyForUser(this.encryption.publicKey);
			if (!e2eKey) {
				throw new Error('Failed to wrap the new room key');
			}
			return { e2eKeyId: this.keyID, e2eKey };
		} catch (error) {
			console.error('Error resetting group key: ', error);
			throw error;
		}
	}

	// Request a key to this room
	// We're debouncing this function to avoid multiple calls
	// when you join a room with a lot of messages and nobody
	// can send the encryption key at the moment.
	// Each time you see a encrypted message of a room that you don't have a key
	// this will be called again and run once in 5 seconds
	requestRoomKey = debounce(
		async (e2eKeyId: string) => {
			try {
				await e2eRequestRoomKey(this.roomId, e2eKeyId);
			} catch {
				// do nothing
			}
		},
		5000,
		true
	);

	// Create an encrypted key for this room based on users
	encryptKeyForOtherParticipants = async () => {
		try {
			const [decryptedOldGroupKeys, result] = await Promise.all([
				this.exportOldRoomKeys(this.subscription?.oldRoomKeys),
				e2eGetUsersOfRoomWithoutKey(this.roomId)
			]);
			if (result.success) {
				const { users } = result;
				if (!users.length) {
					return;
				}
				const { version } = store.getState().server;
				if (compareServerVersion(version, 'greaterThanOrEqualTo', '7.0.0')) {
					const suggestedKeys = await Promise.all(
						users.map(async user => {
							if (!user.e2e?.public_key) {
								return;
							}
							const [key, oldKeys] = await Promise.all([
								this.encryptRoomKeyForUser(user.e2e.public_key),
								this.encryptOldKeysForParticipant(user.e2e?.public_key, decryptedOldGroupKeys)
							]);
							return key ? { _id: user._id, key, ...(oldKeys && { oldKeys }) } : undefined;
						})
					);
					const wrappedKeys = suggestedKeys.filter(key => key !== undefined);
					if (wrappedKeys.length) {
						await provideUsersSuggestedGroupKeys({ [this.roomId]: wrappedKeys });
					}
				} else {
					await Promise.all(
						users.map(async user => {
							if (user.e2e?.public_key) {
								const key = await this.encryptRoomKeyForUser(user.e2e.public_key);
								if (key) {
									await e2eUpdateGroupKey(user?._id, this.roomId, key);
								}
							}
						})
					);
				}
			}
		} catch (e) {
			log(e);
		}
	};

	// Encrypt the room key to each user in
	encryptRoomKeyForUser = async (publicKey: string) => {
		const { keyID, sessionKeyExportedString } = this;
		try {
			const recipient = await importAccountKey(EJSON.parse(publicKey), true);
			return await wrapRoomKey(recipient, this.roomId, keyID, sessionKeyExportedString);
		} catch (e) {
			log(e);
		}
	};

	// Provide this room key to a user
	provideKeyToUser = async (keyId: string) => {
		// Don't provide a key if the keyId received
		// is different than the current one
		if (this.keyID !== keyId) {
			return;
		}

		await this.encryptKeyForOtherParticipants();
	};

	async encryptOldKeysForParticipant(publicKey: string | undefined, oldRoomKeys: OldRoomKey[] | undefined) {
		if (!publicKey || !oldRoomKeys?.length) {
			return;
		}

		try {
			const recipient = await importAccountKey(EJSON.parse(publicKey), true);
			const keys = [];
			for (const oldRoomKey of oldRoomKeys) {
				if (oldRoomKey.E2EKey) {
					const E2EKey = await wrapRoomKey(recipient, this.roomId, oldRoomKey.e2eKeyId, oldRoomKey.E2EKey);
					keys.push({ ...oldRoomKey, E2EKey });
				}
			}
			return keys;
		} catch (e) {
			log(e);
		}
	}

	async exportOldRoomKeys(oldKeys: OldRoomKey[] | undefined) {
		if (!oldKeys || oldKeys.length === 0) {
			return [];
		}

		const keys = [];
		for await (const key of oldKeys) {
			try {
				if (!key.E2EKey || !this.encryption.privateKey) {
					continue;
				}

				const { sessionKeyExportedString } = await this.importRoomKey(key.E2EKey, this.encryption.privateKey, key.e2eKeyId);
				keys.push({
					...key,
					E2EKey: sessionKeyExportedString
				});
			} catch (e) {
				log(e);
			}
		}

		return keys;
	}

	async encryptGroupKeyForParticipantsWaitingForTheKeys(users: any[]) {
		if (!this.ready) {
			return;
		}

		const decryptedOldGroupKeys = await this.exportOldRoomKeys(this.subscription?.oldRoomKeys);
		const usersWithKeys = await Promise.all(
			users.map(async user => {
				const { _id, public_key } = user;
				const key = await this.encryptRoomKeyForUser(public_key);
				if (!key) {
					return;
				}
				const oldKeys = await this.encryptOldKeysForParticipant(public_key, decryptedOldGroupKeys);
				return { _id, key, ...(oldKeys && { oldKeys }) };
			})
		);

		return usersWithKeys.filter(key => key !== undefined);
	}

	// Encrypt text - returns structured object with algorithm
	encryptText = async (
		text: string
	): Promise<
		| { algorithm: 'rc.v2.aes-sha2'; kid: string; iv: string; ciphertext: string }
		| { algorithm: 'rc.v1.aes-sha2'; ciphertext: string }
	> => {
		const textBuffer = utf8ToBuffer(text);
		if (this.algorithm === 'A256GCM') {
			const vectorBase64 = await randomBytes(12);
			const vector = b64ToBuffer(vectorBase64);
			const data = await aesGcmEncrypt(bufferToB64(textBuffer), bufferToHex(this.roomKey), bufferToHex(vector));
			return {
				algorithm: 'rc.v2.aes-sha2' as const,
				kid: this.keyID,
				iv: vectorBase64,
				ciphertext: data
			};
		}

		const vectorBase64 = await randomBytes(16);
		const vector = b64ToBuffer(vectorBase64);
		const data = b64ToBuffer(await aesEncrypt(bufferToB64(textBuffer), bufferToHex(this.roomKey), bufferToHex(vector)));
		return {
			algorithm: 'rc.v1.aes-sha2' as const,
			ciphertext: this.keyID + bufferToB64(joinVectorData(vector, data))
		};
	};

	// Encrypt messages
	encrypt = async (message: IMessage): Promise<IMessage | undefined> => {
		if (!this.ready) {
			return;
		}

		try {
			const content = await this.encryptText(EJSON.stringify({ msg: message.msg || '' }));

			const encryptedMessage = {
				...message,
				t: E2E_MESSAGE_TYPE,
				e2e: E2E_STATUS.PENDING,
				e2eMentions: getE2EEMentions(message.msg),
				content
			} as IMessage;

			delete encryptedMessage.msg;

			return encryptedMessage;
		} catch (e) {
			// Do nothing
			console.error(e);
		}
	};

	encryptFile = async (_rid: string, file: TSendFileMessageFileInfo): TEncryptFileResult => {
		const { path } = file;
		const vectorBuffer = b64ToBuffer(await randomBytes(16));
		const keyBuffer = b64ToBuffer(await generateAESCTRKey());
		const exportedKey = await exportAESCTR(keyBuffer);
		const ivBase64 = bufferToB64(vectorBuffer);
		const checksum = await calculateFileChecksum(path);
		const encryptedFile = await encryptAESCTR(path, exportedKey.k, ivBase64);

		const getContent: TGetContent = async (_id, fileUrl) => {
			const attachments: IAttachment[] = [];
			let att: IAttachment = {
				title: file.name,
				type: 'file',
				description: file.description,
				title_link: fileUrl,
				title_link_download: true,
				encryption: {
					key: exportedKey,
					iv: ivBase64
				},
				hashes: {
					sha256: checksum
				}
			};
			if (file.type && /^image\/.+/.test(file.type)) {
				att = {
					...att,
					image_url: fileUrl,
					image_type: file.type,
					image_size: file.size,
					...(file.width &&
						file.height && {
							image_dimensions: {
								width: file.width,
								height: file.height
							}
						})
				};
			} else if (file.type && /^audio\/.+/.test(file.type)) {
				att = {
					...att,
					audio_url: fileUrl,
					audio_type: file.type,
					audio_size: file.size
				};
			} else if (file.type && /^video\/.+/.test(file.type)) {
				att = {
					...att,
					video_url: fileUrl,
					video_type: file.type,
					video_size: file.size
				};
			} else {
				att = {
					...att,
					size: file.size,
					format: getFileExtension(file.path)
				};
			}
			attachments.push(att);

			const files = [
				{
					_id,
					name: file.name,
					type: file.type,
					size: file.size
				}
			];

			const data = EJSON.stringify({
				msg: file.msg || '',
				attachments,
				files,
				file: files[0]
			});

			const encryptedResult = await this.encryptText(data);
			return encryptedResult;
		};

		const fileContentData = {
			type: file.type,
			typeGroup: file.type?.split('/')[0],
			name: file.name,
			encryption: {
				key: exportedKey,
				iv: ivBase64
			},
			hashes: {
				sha256: checksum
			}
		};

		const fileContent = await this.encryptText(EJSON.stringify(fileContentData));

		return {
			file: {
				...file,
				type: 'file',
				name: sha256(file.name ?? 'File message'),
				path: encryptedFile
			},
			getContent,
			fileContent
		};
	};

	decryptFileContent = async (data: IServerAttachment) => {
		if (data.content?.algorithm === 'rc.v1.aes-sha2' || data.content?.algorithm === 'rc.v2.aes-sha2') {
			const content = await this.decryptContent(data.content);
			Object.assign(data, content);
		}
		return data;
	};

	parse = (
		payload: string | IMessage['content']
	): {
		kid: string;
		iv: ArrayBuffer;
		ciphertext: string;
	} => {
		// v2: {"kid":"...", "iv": "...", "ciphertext":"..."}
		if (typeof payload !== 'string' && payload?.algorithm === 'rc.v2.aes-sha2') {
			return { kid: payload.kid, iv: b64ToBuffer(payload.iv), ciphertext: payload.ciphertext };
		}
		// v1: kid + base64(vector + ciphertext)
		const message = typeof payload === 'string' ? payload : payload?.ciphertext || '';
		const kid = message.slice(0, 12);
		const contentBuffer = b64ToBuffer(message.slice(12) as string);
		const [iv, ciphertext] = splitVectorData(contentBuffer);
		return { kid, iv, ciphertext: bufferToB64(ciphertext) };
	};

	doDecrypt = async (ciphertext: string, key: ArrayBuffer, iv: ArrayBuffer, algorithm: TAlgorithm) => {
		const keyHex = bufferToHex(key);
		const ivHex = bufferToHex(iv);
		let decrypted;
		if (algorithm === 'A256GCM') {
			decrypted = await aesGcmDecrypt(ciphertext, keyHex, ivHex);
		} else {
			decrypted = await aesDecrypt(ciphertext, keyHex, ivHex);
		}
		if (!decrypted) {
			return null;
		}
		return EJSON.parse(bufferToUtf8(b64ToBuffer(decrypted)));
	};

	decryptContent = async (content: IMessage['content'] | string) => {
		try {
			if (!content) {
				return null;
			}

			const { kid, iv, ciphertext } = this.parse(content);

			if (kid !== this.keyID) {
				const oldRoomKey = this.subscription?.oldRoomKeys?.find((key: any) => key.e2eKeyId === kid);
				if (oldRoomKey?.E2EKey && this.encryption.privateKey) {
					const { roomKey, algorithm } = await this.importRoomKey(oldRoomKey.E2EKey, this.encryption.privateKey, kid);
					return this.doDecrypt(ciphertext, roomKey, iv, algorithm);
				}
				return null;
			}

			return this.doDecrypt(ciphertext, this.roomKey, iv, this.algorithm);
		} catch (error) {
			console.error(error);
			return null;
		}
	};

	// Decrypt messages
	decrypt = async (message: IMessage) => {
		if (!this.ready) {
			return message;
		}

		try {
			const { t, e2e } = message;

			// If message type is e2e and it's encrypted still
			if (t === E2E_MESSAGE_TYPE && e2e !== E2E_STATUS.DONE) {
				const content = await this.decryptContent(message.content || message.msg);
				message = {
					...message,
					...content,
					attachments: content.attachments?.map((att: IAttachment) => ({
						...att,
						e2e: 'pending'
					}))
				};
				if (content.text) {
					message.msg = content.text;
				}

				const decryptedMessage = {
					...message,
					e2e: 'done'
				};

				const decryptedMessageWithQuote = await this.decryptQuoteAttachment(decryptedMessage as IMessage);
				return decryptedMessageWithQuote;
			}
		} catch {
			// Do nothing
		}

		return message;
	};

	async decryptQuoteAttachment(message: IMessage) {
		const urls = message?.msg?.match(getMessageUrlRegex()) || [];
		const quoteAttachments = await Promise.all(
			urls.map(async (url: string): Promise<IAttachment | null> => {
				const parsedUrl = parse(url, true);
				const messageId = parsedUrl.query?.msg;
				if (!messageId) {
					return null;
				}

				// From local db
				const messageFromDB = await getMessageById(messageId);
				if (messageFromDB && messageFromDB.e2e === 'done') {
					const decryptedQuoteMessage = mapMessageFromDB(messageFromDB);
					return createQuoteAttachment(decryptedQuoteMessage, url);
				}

				// From API
				const quotedMessageObject = await getSingleMessage(messageId);
				if (!quotedMessageObject) {
					return null;
				}
				const decryptedQuoteMessage = await this.decrypt(mapMessageFromAPI(quotedMessageObject));
				return createQuoteAttachment(decryptedQuoteMessage as IMessage, url);
			})
		);
		message.attachments = [
			...(message.attachments || []),
			...quoteAttachments.filter((attachment): attachment is IAttachment => attachment !== null)
		];
		return message;
	}

	decryptSubscription = async (subscription: Partial<ISubscription>) => {
		if (!this.ready) {
			return subscription;
		}

		// If the subscription doesn't have a lastMessage just return
		const { rid, lastMessage } = subscription;
		if (!lastMessage) {
			return subscription;
		}

		const { t, e2e } = lastMessage;

		// If it's not an encrypted message
		if (t !== E2E_MESSAGE_TYPE) {
			return subscription;
		}

		// If already marked as decrypted in the incoming data
		if (e2e === E2E_STATUS.DONE) {
			return subscription;
		}

		if (!rid) {
			return subscription;
		}

		if (
			this.subscription?.lastMessage?._updatedAt &&
			lastMessage?._updatedAt &&
			new Date(this.subscription.lastMessage._updatedAt).getTime() === new Date(lastMessage._updatedAt).getTime() &&
			this.subscription?.lastMessage?.e2e === E2E_STATUS.DONE
		) {
			// Same message already decrypted in DB, return subscription with DB's decrypted version
			return {
				...subscription,
				lastMessage: this.subscription?.lastMessage
			};
		}

		const decryptedMessage = await this.decrypt(lastMessage as IMessage);
		return {
			...subscription,
			lastMessage: decryptedMessage
		};
	};
}
