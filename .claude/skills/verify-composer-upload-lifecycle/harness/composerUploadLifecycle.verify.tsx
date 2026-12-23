import fs from 'fs';
import path from 'path';
import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect, type RefObject } from 'react';
import { Provider } from 'react-redux';

import { selectServerRequest } from '../../../../app/actions/server';
import { setUser } from '../../../../app/actions/login';
import { addSettings } from '../../../../app/actions/settings';
import { ComposerAttachments } from '../../../../app/containers/MessageComposer/components/Attachments/ComposerAttachments';
import { ComposerProvider } from '../../../../app/containers/MessageComposer/ComposerStore';
import { useMessageComposerApi } from '../../../../app/containers/MessageComposer/context';
import { type IMessageComposerRef } from '../../../../app/containers/MessageComposer/interfaces';
import { MessageComposerContainer } from '../../../../app/containers/MessageComposer/MessageComposerContainer';
import {
	createMessageActionStore,
	MessageActionProvider,
	type TMessageActionStore
} from '../../../../app/containers/message/stores/MessageActionStore';
import { type IShareAttachment } from '../../../../app/definitions/IAttachment';
import { type TSubscriptionModel } from '../../../../app/definitions/ISubscription';
import { type TUploadModel } from '../../../../app/definitions/IUpload';
import AudioWaveform from '../../../../app/lib/database/model/AudioWaveform';
import CustomEmoji from '../../../../app/lib/database/model/CustomEmoji';
import FrequentlyUsedEmoji from '../../../../app/lib/database/model/FrequentlyUsedEmoji';
import Message from '../../../../app/lib/database/model/Message';
import Permission from '../../../../app/lib/database/model/Permission';
import Role from '../../../../app/lib/database/model/Role';
import Room from '../../../../app/lib/database/model/Room';
import Setting from '../../../../app/lib/database/model/Setting';
import SlashCommand from '../../../../app/lib/database/model/SlashCommand';
import Subscription from '../../../../app/lib/database/model/Subscription';
import Thread from '../../../../app/lib/database/model/Thread';
import ThreadMessage from '../../../../app/lib/database/model/ThreadMessage';
import Upload from '../../../../app/lib/database/model/Upload';
import User from '../../../../app/lib/database/model/User';
import appSchema from '../../../../app/lib/database/schema/app';
import { getUploadPath, uploadQueue } from '../../../../app/lib/methods/sendFileMessage/utils';
import { initStore } from '../../../../app/lib/store/auxStore';
import { mockedStore } from '../../../../app/reducers/mockedStore';
import UploadProgress from '../../../../app/views/RoomView/components/UploadProgress';
import { ShareView } from '../../../../app/views/ShareView';

type GateName = 'quote' | 'find' | 'create' | 'prepare' | 'draft';
type PendingUpload = { upload: object; accept: () => void; reject: () => void };

const mockGates = {
	held: new Set<GateName>(),
	waiting: { quote: [], find: [], create: [], prepare: [], draft: [] } as Record<GateName, (() => void)[]>,
	pass(name: GateName) {
		return this.held.has(name) ? new Promise<void>(resolve => this.waiting[name].push(resolve)) : Promise.resolve();
	}
};
const mockUploads: PendingUpload[] = [];
const mockPostedMessages: { msg?: string }[] = [];

jest.mock('../../../../app/lib/database', () => ({
	__esModule: true,
	default: {
		get active() {
			return (globalThis as unknown as { verifyDatabase: unknown }).verifyDatabase;
		},
		servers: { get: () => ({ find: () => Promise.resolve({}) }) }
	}
}));
jest.mock('../../../../app/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn(),
	logEvent: jest.fn(),
	events: {}
}));
jest.mock('../../../../app/lib/methods/helpers/fetch', () => ({
	__esModule: true,
	default: jest.fn((_url: string, { body }: { body: string }) => {
		mockPostedMessages.push(JSON.parse(body));
		return Promise.resolve({});
	})
}));
jest.mock('../../../../app/lib/database/services/Message', () => {
	const getMessage = (id: string) => Promise.resolve({ id, rid: 'room-id', msg: `Message ${id}`, attachments: [] });
	return { getMessageById: getMessage, getMessageOrThreadMessageById: getMessage };
});
jest.mock('../../../../app/lib/methods/getPermalinks', () => ({
	getPermalinkMessage: async ({ id }: { id: string }) => {
		await mockGates.pass('quote');
		return `https://server/channel/general?msg=${id}`;
	}
}));
jest.mock('../../../../app/lib/encryption', () => ({
	Encryption: {
		canSendToRoom: () => Promise.resolve(true),
		encryptFile: async (_rid: string, file: unknown) => {
			await mockGates.pass('prepare');
			return { file };
		}
	}
}));
jest.mock('../../../../app/lib/methods/helpers/fileUpload', () => ({
	__esModule: true,
	default: class {
		private pending?: PendingUpload;

		send() {
			return new Promise((resolve, reject) => {
				this.pending = {
					upload: this,
					accept: () => resolve({ file: { _id: 'file-id', url: '/file' } }),
					reject: () => reject(new Error('Network request failed'))
				};
				mockUploads.push(this.pending);
			});
		}

		cancel() {
			this.pending?.reject();
		}
	}
}));

const rid = 'room-id';
const server = 'https://server';
const user = { id: 'user-id', username: 'rocket.cat', token: 'token' };
const quotedMessageId = 'quoted-message';
const otherQuotedMessageId = 'other-quoted-message';
const reactedMessageId = 'reacted-message';
const caption = 'my caption';
const quoteLink = `?msg=${quotedMessageId}`;
const attachment = {
	filename: 'photo.jpg',
	size: 1,
	mime: 'image/jpeg',
	path: 'file:///tmp/photo.jpg',
	canUpload: true
} as IShareAttachment;
const secondCaption = 'another caption';
const secondAttachment = { ...attachment, filename: 'second.jpg', path: 'file:///tmp/second.jpg' } as IShareAttachment;
const uploadPath = getUploadPath(attachment.path, rid);

const settle = async () => {
	for (let turn = 0; turn < 8; turn += 1) {
		await act(async () => {
			await new Promise(resolve => setTimeout(resolve, 2));
		});
	}
};

const createDatabase = () => {
	const database = new Database({
		adapter: new LokiJSAdapter({
			schema: appSchema,
			useWebWorker: false,
			useIncrementalIndexedDB: false,
			dbName: `verify-${Math.random()}`
		} as never),
		modelClasses: [
			Subscription,
			Room,
			Message,
			Thread,
			ThreadMessage,
			CustomEmoji,
			FrequentlyUsedEmoji,
			Upload,
			Setting,
			Role,
			Permission,
			SlashCommand,
			User,
			AudioWaveform
		]
	});
	(globalThis as unknown as { verifyDatabase: Database }).verifyDatabase = database;
	return database;
};

const storedUpload = async (database: Database) => {
	const [upload] = await database.get<TUploadModel>('uploads').query().fetch();
	return upload;
};

type SendState = 'idle' | 'pending' | 'returned';
type AddAttachments = (files: IShareAttachment[]) => void;

const AttachmentsApi = ({ apiRef }: { apiRef: { current: AddAttachments } }) => {
	const { addAttachments } = useMessageComposerApi();
	useEffect(() => {
		apiRef.current = addAttachments;
	}, [addAttachments, apiRef]);
	return null;
};

const renderRoom = async ({ hasQuote }: { hasQuote: boolean }) => {
	const composerRef = { current: null } as RefObject<IMessageComposerRef | null>;
	const addAttachmentsRef: { current: AddAttachments } = { current: () => {} };
	const editRequest = jest.fn(async (_edit: object) => messageActionStore.getState().actions.clear());
	const messageActionStore = createMessageActionStore(hasQuote ? { kind: 'quote', messageIds: [quotedMessageId] } : undefined);
	render(
		<Provider store={mockedStore}>
			<UploadProgress rid={rid} user={user} baseUrl={server} width={300} top={0} />
			<MessageActionProvider store={messageActionStore}>
				<ComposerProvider
					rid={rid}
					t='c'
					roomTitle='general'
					onSendMessage={jest.fn()}
					editCancel={messageActionStore.getState().actions.clear}
					editRequest={editRequest}>
					<MessageComposerContainer ref={composerRef}>
						<>
							<ComposerAttachments />
							<AttachmentsApi apiRef={addAttachmentsRef} />
						</>
					</MessageComposerContainer>
				</ComposerProvider>
			</MessageActionProvider>
		</Provider>
	);
	await settle();
	const compose = async (file: IShareAttachment, text: string) => {
		act(() => addAttachmentsRef.current([file]));
		fireEvent.changeText(screen.getByTestId('message-composer-input'), text);
		await settle();
	};
	await compose(attachment, caption);
	return { composerRef, messageActionStore, editRequest, compose };
};

const composerHasFile = () => screen.queryByTestId('message-composer-attachment-0') !== null;
const quotedInComposer = (messageActionStore: TMessageActionStore) => {
	const { action } = messageActionStore.getState();
	return action?.kind === 'quote' && action.messageIds.includes(quotedMessageId);
};
const pressSend = () => fireEvent.press(screen.getByTestId('message-composer-send'));
const retryFailedUpload = async () => {
	const tryAgain = screen.queryByText('Try again');
	if (tryAgain) {
		fireEvent.press(tryAgain);
		await settle();
		mockUploads.at(-1)?.accept();
		await settle();
	}
};
const posted = (text: string) => mockPostedMessages.some(({ msg }) => msg?.includes(text));

type Tap = 'tap1' | 'tap2';
type Run = Tap | 'retry';
type Stage = 'idle' | 'quoting' | 'finding' | 'missed' | 'preparing' | 'sending' | 'unsaved' | 'done';

const createRecorder = async (database: Database, { hasQuote }: { hasQuote: boolean }) => {
	const uploads = database.get<TUploadModel>('uploads');
	const realFind = uploads.find.bind(uploads);
	const realCreate = uploads.create.bind(uploads);
	let nextCreateFails = false;
	let holdFind = true;
	const foundRecords: boolean[] = [];
	uploads.find = async id => {
		if (!holdFind) {
			return realFind(id);
		}
		await mockGates.pass('find');
		const found = await realFind(id).catch(() => undefined);
		foundRecords.push(found !== undefined);
		return found ?? realFind(id);
	};
	uploads.create = async build => {
		await mockGates.pass('create');
		if (nextCreateFails) {
			nextCreateFails = false;
			throw new Error('database write failed');
		}
		return realCreate(build);
	};
	mockGates.held = new Set<GateName>(['quote', 'find', 'create', 'prepare']);

	const { composerRef, messageActionStore } = await renderRoom({ hasQuote });
	const stage: Record<Run, Stage> = { tap1: 'idle', tap2: 'idle', retry: 'idle' };
	const uploadOwners = new Map<object, Run>();
	const ownPending: Partial<Record<Run, PendingUpload>> = {};
	const observations: object[] = [];

	const observe = async (action?: string, params?: unknown[], unsettled = false) => {
		holdFind = false;
		const upload = await storedUpload(database);
		holdFind = true;
		const activeUpload = uploadQueue[uploadPath];
		const state = {
			hasQuote,
			record: upload ? (upload.error ? 'failed' : 'uploading') : 'none',
			queueOwner: activeUpload ? uploadOwners.get(activeUpload) : 'none',
			stage: { ...stage },
			delivered: mockPostedMessages.length,
			deliveredText: posted(caption),
			...(!unsettled && {
				editing: messageActionStore.getState().action?.kind === 'edit',
				composerFile: composerHasFile(),
				composerText: composerRef.current?.getText() === caption
			})
		};
		observations.push({ ...(action && { action }), ...(params && { params }), state });
	};

	const release = async (gate: GateName) => {
		const resume = mockGates.waiting[gate].shift();
		if (!resume) {
			throw new Error(`no send waits at ${gate}`);
		}
		resume();
		await settle();
	};

	await observe();

	return {
		observations,
		tapSend: async (run: Tap) => {
			pressSend();
			await settle();
			stage[run] = hasQuote ? 'quoting' : 'finding';
			await observe('TapSend', [run]);
		},
		startEdit: async () => {
			messageActionStore.getState().actions.requestEditing('edited-message');
			await settle();
			await observe('StartEdit');
		},
		quotePrepared: async (run: Tap) => {
			await release('quote');
			stage[run] = 'finding';
			await observe('QuotePrepared', [run]);
		},
		findUploadRecord: async (run: Run) => {
			await release('find');
			stage[run] = foundRecords.at(-1) ? 'preparing' : 'missed';
			await observe('FindUploadRecord', [run]);
		},
		createUploadRecord: async (run: Run, writes = true) => {
			nextCreateFails = !writes;
			holdFind = false;
			const preparing = mockGates.waiting.prepare.length;
			await release('create');
			const saved = mockGates.waiting.prepare.length > preparing;
			stage[run] = saved ? 'preparing' : 'unsaved';
			await observe('CreateUploadRecord', [run, writes], !saved);
			if (!saved && messageActionStore.getState().action?.kind !== 'edit') {
				stage[run] = 'done';
				await observe('UnsavedFileReturns', [run]);
			}
		},
		endEditBeforeFileReturns: async (run: Tap) => {
			fireEvent.press(screen.getByTestId('message-composer-cancel-edit'));
			await settle();
			await observe('EndEdit', undefined, true);
			stage[run] = 'done';
			await observe('UnsavedFileReturns', [run]);
		},
		uploadStarts: async (run: Run) => {
			await release('prepare');
			const pending = mockUploads.at(-1) as PendingUpload;
			uploadOwners.set(pending.upload, run);
			ownPending[run] = pending;
			stage[run] = 'sending';
			await observe('UploadStarts', [run]);
		},
		serverAccepts: async (run: Run) => {
			ownPending[run]?.accept();
			await settle();
			stage[run] = 'done';
			await observe('ServerAccepts', [run]);
		},
		uploadFails: async (run: Run) => {
			holdFind = false;
			ownPending[run]?.reject();
			await settle();
			stage[run] = 'done';
			await observe('UploadFails', [run]);
		},
		cancelUpload: async (run: Run) => {
			fireEvent.press(screen.getByLabelText('Cancel upload'));
			await settle();
			stage[run] = 'done';
			await observe('CancelUpload');
		},
		tapTryAgain: async () => {
			fireEvent.press(screen.getByText('Try again'));
			await settle();
			stage.retry = 'finding';
			await observe('TapTryAgain');
		}
	};
};

const quoteNames: Record<string, string> = {
	[quotedMessageId]: 'sent',
	[otherQuotedMessageId]: 'other',
	[reactedMessageId]: 'reacted'
};

const createUnsavedSend = async (database: Database) => {
	await database.write(() =>
		database.get<TSubscriptionModel>('subscriptions').create(subscription => {
			subscription._raw.id = rid;
		})
	);
	const uploads = database.get<TUploadModel>('uploads');
	const saveUpload = uploads.create.bind(uploads);
	let canSaveUploads = false;
	uploads.create = async build => {
		await mockGates.pass('create');
		if (!canSaveUploads) {
			throw new Error('database write failed');
		}
		return saveUpload(build);
	};
	const subscriptions = database.get<TSubscriptionModel>('subscriptions');
	const findSubscription = subscriptions.find.bind(subscriptions);
	subscriptions.find = async id => {
		await mockGates.pass('draft');
		return findSubscription(id);
	};
	mockGates.held.add('create');
	const { composerRef, messageActionStore, editRequest, compose } = await renderRoom({ hasQuote: true });
	let send: SendState = 'idle';
	let secondSend: SendState = 'idle';
	const observations: object[] = [];

	const isRecording = () => screen.queryByTestId('message-composer-delete-audio') !== null;
	const inInput = (text: string) => !isRecording() && composerRef.current?.getText().includes(text) === true;
	const captionInInput = () => inInput(caption);
	const captions = () => [captionInInput() && 'first', inInput(secondCaption) && 'second'].filter(Boolean);
	const quotes = () => {
		const { action } = messageActionStore.getState();
		const messageIds = action?.kind === 'quote' ? action.messageIds : [];
		return messageIds.map(messageId => quoteNames[messageId]);
	};
	const observe = (action?: string) =>
		observations.push({
			...(action && { action }),
			state: {
				hasQuote: true,
				send,
				secondSend,
				recording: isRecording(),
				action: messageActionStore.getState().action?.kind ?? 'none',
				quotes: quotes(),
				captions: captions()
			}
		});
	const failNextUploadSave = async () => {
		expect(mockGates.waiting.create).toHaveLength(1);
		mockGates.waiting.create.splice(0).forEach(resume => resume());
		await settle();
	};
	const press = async (testID: string) => {
		fireEvent.press(screen.getByTestId(testID));
		await settle();
	};

	observe();

	return {
		observations,
		composerContents: () => ({
			file: composerHasFile(),
			caption: captionInInput(),
			quote: quotedInComposer(messageActionStore)
		}),
		tapSend: async () => {
			await press('message-composer-send');
			send = 'pending';
			observe('TapSend');
		},
		fileReturns: async () => {
			await failNextUploadSave();
			send = 'returned';
			observe('FileReturns');
		},
		tapSendAgain: async (text: string) => {
			await compose(secondAttachment, text);
			await press('message-composer-send');
			secondSend = 'pending';
			observe('TapSendAgain');
		},
		secondFileReturns: async () => {
			await failNextUploadSave();
			secondSend = 'returned';
			observe('SecondFileReturns');
		},
		sendEverythingInComposer: async () => {
			canSaveUploads = true;
			mockGates.held.clear();
			for (let taps = 0; taps < 2 && composerHasFile(); taps += 1) {
				await press('message-composer-send');
				mockUploads.splice(0).forEach(({ accept }) => accept());
				await settle();
			}
		},
		quoteAnother: async () => {
			messageActionStore.getState().actions.requestQuote(otherQuotedMessageId);
			await settle();
			observe('QuoteAnother');
		},
		saveDraft: async () => {
			const input = screen.getByTestId('message-composer-input');
			fireEvent(input, 'focus');
			await settle();
			fireEvent(input, 'blur');
			await settle();
		},
		holdDraftLoad: () => mockGates.held.add('draft'),
		draftLoads: async () => {
			expect(mockGates.waiting.draft).not.toHaveLength(0);
			mockGates.held.delete('draft');
			mockGates.waiting.draft.splice(0).forEach(resume => resume());
			await settle();
			observe('DraftLoads');
		},
		startRecording: async () => {
			await press('message-composer-send-audio');
			observe('StartRecording');
		},
		endRecording: async () => {
			await press('message-composer-delete-audio');
			observe('EndRecording');
		},
		startEdit: async () => {
			messageActionStore.getState().actions.requestEditing('edited-message');
			await settle();
			observe('StartEdit');
		},
		cancelEdit: async () => {
			await press('message-composer-cancel-edit');
			observe('CancelEdit');
		},
		saveEdit: async (text: string) => {
			fireEvent.changeText(screen.getByTestId('message-composer-input'), text);
			await settle();
			await press('message-composer-send');
		},
		clearInput: async () => {
			fireEvent.changeText(screen.getByTestId('message-composer-input'), '');
			await settle();
		},
		savedEdits: () => editRequest.mock.calls.map(([edit]) => edit),
		startReacting: async () => {
			messageActionStore.getState().actions.startReacting(reactedMessageId);
			await settle();
			observe('StartReacting');
		},
		closeReactionPicker: async () => {
			messageActionStore.getState().actions.clear();
			await settle();
			observe('CloseReactionPicker');
		}
	};
};

const saveTrace = (name: string, observations: object[]) => {
	const traceDir = process.env.VERIFY_TRACE_DIR;
	if (traceDir) {
		fs.writeFileSync(path.join(traceDir, `${name}.jsonl`), `${observations.map(line => JSON.stringify(line)).join('\n')}\n`);
	}
};

let database: Database;

beforeAll(() => {
	logger.silence();
	mockedStore.dispatch(selectServerRequest(server, '8.5.0'));
	mockedStore.dispatch(setUser(user));
	mockedStore.dispatch(addSettings({ Message_AudioRecorderEnabled: true }));
	initStore(mockedStore);
});

beforeEach(() => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	jest.spyOn(console, 'log').mockImplementation(() => {});
	mockGates.held.clear();
	Object.values(mockGates.waiting).forEach(waiting => waiting.splice(0));
	mockUploads.length = 0;
	mockPostedMessages.length = 0;
	Object.keys(uploadQueue).forEach(key => delete uploadQueue[key]);
	database = createDatabase();
});

afterEach(cleanup);

describe('recorded runs', () => {
	it('sent', async () => {
		const run = await createRecorder(database, { hasQuote: false });
		await run.tapSend('tap1');
		await run.findUploadRecord('tap1');
		await run.createUploadRecord('tap1');
		await run.uploadStarts('tap1');
		await run.serverAccepts('tap1');
		saveTrace('sent', run.observations);
	});

	it('failed-then-retry', async () => {
		const run = await createRecorder(database, { hasQuote: true });
		await run.tapSend('tap1');
		await run.quotePrepared('tap1');
		await run.findUploadRecord('tap1');
		await run.createUploadRecord('tap1');
		await run.uploadStarts('tap1');
		await run.uploadFails('tap1');
		await run.tapTryAgain();
		await run.findUploadRecord('retry');
		await run.uploadStarts('retry');
		await run.serverAccepts('retry');
		saveTrace('failed-then-retry', run.observations);
	});

	it('not-saved-then-sent', async () => {
		const run = await createRecorder(database, { hasQuote: false });
		await run.tapSend('tap1');
		await run.findUploadRecord('tap1');
		await run.createUploadRecord('tap1', false);
		await run.tapSend('tap2');
		await run.findUploadRecord('tap2');
		await run.createUploadRecord('tap2');
		await run.uploadStarts('tap2');
		await run.serverAccepts('tap2');
		saveTrace('not-saved-then-sent', run.observations);
	});

	it('double-tap', async () => {
		const run = await createRecorder(database, { hasQuote: true });
		await run.tapSend('tap1');
		const canTapAgain = composerHasFile();
		if (canTapAgain) {
			await run.tapSend('tap2');
		}
		await run.quotePrepared('tap1');
		if (canTapAgain) {
			await run.quotePrepared('tap2');
		}
		await run.findUploadRecord('tap1');
		if (canTapAgain) {
			await run.findUploadRecord('tap2');
		}
		await run.createUploadRecord('tap1');
		if (canTapAgain) {
			await run.createUploadRecord('tap2');
		}
		saveTrace('double-tap', run.observations);
	});

	it('returned-while-editing', async () => {
		const run = await createRecorder(database, { hasQuote: false });
		await run.tapSend('tap1');
		await run.findUploadRecord('tap1');
		await run.startEdit();
		await run.createUploadRecord('tap1', false);
		await run.endEditBeforeFileReturns('tap1');
		saveTrace('returned-while-editing', run.observations);
	});

	it('cancelled', async () => {
		const run = await createRecorder(database, { hasQuote: false });
		await run.tapSend('tap1');
		await run.findUploadRecord('tap1');
		await run.createUploadRecord('tap1');
		await run.uploadStarts('tap1');
		await run.cancelUpload('tap1');
		saveTrace('cancelled', run.observations);
	});

	it('returned-while-recording', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.startRecording();
		await run.fileReturns();
		await run.endRecording();
		saveTrace('returned-while-recording', run.observations);
	});

	it('returned-while-editing-with-quote', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.startEdit();
		await run.fileReturns();
		await run.cancelEdit();
		saveTrace('returned-while-editing-with-quote', run.observations);
	});

	it('returned-while-reacting', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.startReacting();
		await run.fileReturns();
		await run.closeReactionPicker();
		saveTrace('returned-while-reacting', run.observations);
	});

	it('returned-before-the-draft-loads', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.quoteAnother();
		await run.startRecording();
		await run.fileReturns();
		run.holdDraftLoad();
		await run.endRecording();
		await run.draftLoads();
		saveTrace('returned-before-the-draft-loads', run.observations);
	});

	it('two-files-returned', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.tapSendAgain(secondCaption);
		await run.fileReturns();
		await run.secondFileReturns();
		saveTrace('two-files-returned', run.observations);
	});

	it('two-files-returned-after-an-edit', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.tapSendAgain(secondCaption);
		await run.startEdit();
		await run.fileReturns();
		await run.secondFileReturns();
		await run.cancelEdit();
		saveTrace('two-files-returned-after-an-edit', run.observations);
	});
});

describe('replays', () => {
	it('TypedTextNeverLost: Try again after a failed upload sends the text and quote, or the composer has them', async () => {
		const { composerRef, messageActionStore } = await renderRoom({ hasQuote: true });
		pressSend();
		await settle();
		expect(mockUploads).toHaveLength(1);
		mockUploads[0].reject();
		await settle();
		const textInComposer = composerRef.current?.getText().includes(caption);
		const quoteInComposer = quotedInComposer(messageActionStore);
		await retryFailedUpload();

		expect({ textKept: textInComposer || posted(caption), quoteKept: quoteInComposer || posted(quoteLink) }).toEqual({
			textKept: true,
			quoteKept: true
		});
	});

	it('ReturnedFileIsNowhereElse: tapping Send twice while the quote link is prepared does not bring the file back while it uploads', async () => {
		mockGates.held.add('quote');
		await renderRoom({ hasQuote: true });
		pressSend();
		if (composerHasFile()) {
			pressSend();
		}
		await settle();
		mockGates.held.clear();
		mockGates.waiting.quote.splice(0).forEach(resume => resume());
		await settle();

		expect(mockUploads).toHaveLength(1);
		expect(await storedUpload(database)).toBeDefined();
		expect(composerHasFile()).toBe(false);

		mockUploads[0].accept();
		await settle();
		expect(posted(caption)).toBe(true);
		expect(composerHasFile()).toBe(false);
	});

	it('TypedTextNeverLost while editing: a file that was not saved comes back with its text when an edit started meanwhile', async () => {
		const uploads = database.get('uploads');
		mockGates.held.add('create');
		uploads.create = async () => {
			await mockGates.pass('create');
			throw new Error('database write failed');
		};
		const { composerRef, messageActionStore } = await renderRoom({ hasQuote: false });
		pressSend();
		await settle();
		messageActionStore.getState().actions.requestEditing('edited-message');
		await settle();
		mockGates.waiting.create.splice(0).forEach(resume => resume());
		await settle();
		messageActionStore.getState().actions.clear();
		await settle();

		expect(composerHasFile()).toBe(true);
		expect(composerRef.current?.getText()).toContain(caption);
	});

	it('RecordingKeepsCaptionAndQuote: a file that was not saved comes back during a recording, and its caption and quote are in the composer once the recording ends', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.startRecording();
		await run.fileReturns();
		await run.endRecording();
		expect(run.composerContents()).toEqual({ file: true, caption: true, quote: true });
	});

	it('EditKeepsCaptionAndQuote: a file that was not saved comes back during an edit, and its caption and quote are in the composer once the edit is cancelled', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.startEdit();
		await run.fileReturns();
		await run.cancelEdit();
		expect(run.composerContents()).toEqual({ file: true, caption: true, quote: true });
	});

	it('EditKeepsCaptionAndQuote: a file that was not saved comes back during an edit, stays out of the saved edit, and is in the composer with its caption and quote afterwards', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.startEdit();
		await run.fileReturns();
		await run.saveEdit('edited text');
		expect(run.savedEdits()).toEqual([expect.objectContaining({ msg: 'edited text', attachments: undefined })]);
		expect(run.composerContents()).toEqual({ file: true, caption: true, quote: true });
	});

	it('ReactionPickerKeepsCaptionAndQuote: a file that was not saved comes back while the reaction picker is open, and its caption and quote are in the composer once the picker closes', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.startReacting();
		await run.fileReturns();
		await run.closeReactionPicker();
		expect(run.composerContents()).toEqual({ file: true, caption: true, quote: true });
	});

	it('DraftLoadKeepsCaptionAndQuote: a file that was not saved comes back during a recording that started with another quote, and its caption and quote are in the composer once the recording ends', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.quoteAnother();
		await run.startRecording();
		await run.fileReturns();
		await run.endRecording();
		expect(run.composerContents()).toEqual({ file: true, caption: true, quote: true });
	});

	it('DraftLoadKeepsCaptionAndQuote after an edit: a file that was not saved comes back during an edit and a recording that started after a reaction, and its caption and quote are in the composer once both end', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.startReacting();
		await run.saveDraft();
		await run.closeReactionPicker();
		await run.startEdit();
		await run.clearInput();
		await run.startRecording();
		await run.fileReturns();
		await run.endRecording();
		await run.cancelEdit();
		expect(run.composerContents()).toEqual({ file: true, caption: true, quote: true });
	});

	it('ReturnedCaptionsKeepEachOther: two files that were not saved come back, and sending what is in the composer sends both captions', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.tapSendAgain(secondCaption);
		await run.fileReturns();
		await run.secondFileReturns();
		await run.sendEverythingInComposer();
		expect({
			files: mockPostedMessages.length,
			firstCaption: posted(caption),
			secondCaption: posted(secondCaption)
		}).toEqual({ files: 2, firstCaption: true, secondCaption: true });
	});

	it('ReturnedCaptionsKeepEachOther after an edit: two files that were not saved come back during an edit, and sending what is in the composer once the edit is cancelled sends both files and captions', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.tapSendAgain(secondCaption);
		await run.startEdit();
		await run.fileReturns();
		await run.secondFileReturns();
		await run.cancelEdit();
		await run.sendEverythingInComposer();
		expect({
			files: mockPostedMessages.length,
			firstCaption: posted(caption),
			secondCaption: posted(secondCaption)
		}).toEqual({ files: 2, firstCaption: true, secondCaption: true });
	});

	it('ReturnedCaptionsKeepEachOther without a second caption: two files that were not saved come back, and sending what is in the composer sends the caption of the first', async () => {
		const run = await createUnsavedSend(database);
		await run.tapSend();
		await run.tapSendAgain('');
		await run.fileReturns();
		await run.secondFileReturns();
		await run.sendEverythingInComposer();
		expect({ files: mockPostedMessages.length, firstCaption: posted(caption) }).toEqual({ files: 2, firstCaption: true });
	});

	it('TypedTextNeverLost in ShareView: a failed upload keeps the quote for Try again, or gives it back to the Room', async () => {
		const finishShareView = jest.fn();
		const shareView = new (ShareView as unknown as new (props: object) => InstanceType<typeof ShareView>)({
			navigation: { setOptions: jest.fn(), pop: jest.fn() },
			route: { params: { attachments: [attachment], finishShareView, room: { rid, t: 'c' }, thread: '', text: '' } },
			user,
			server,
			serverVersion: '8.3.0',
			dispatch: jest.fn()
		});
		Object.assign(shareView.state, { attachments: [{ ...attachment }], selected: attachment });
		const composerRef: { current: { getText: () => string } | null } = { current: { getText: () => caption } };
		Object.assign(shareView, { messageComposerRef: composerRef });
		(shareView as unknown as { messageActionStore: TMessageActionStore }).messageActionStore
			.getState()
			.actions.setQuoteMessageIds([quotedMessageId]);

		const sending = shareView.send();
		shareView.componentWillUnmount();
		composerRef.current = null;
		await settle();
		mockUploads[0].reject();
		await sending;
		render(<UploadProgress rid={rid} user={user} baseUrl={server} width={300} top={0} />);
		await settle();
		await retryFailedUpload();

		const quoteReturned = finishShareView.mock.lastCall?.[1]?.includes(quotedMessageId) ?? false;
		expect({ quoteKept: quoteReturned || posted(quoteLink) }).toEqual({ quoteKept: true });
	});
});
