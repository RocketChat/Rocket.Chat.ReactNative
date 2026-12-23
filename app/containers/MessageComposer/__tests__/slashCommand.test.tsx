import { createRef } from 'react';
import { Alert } from 'react-native';
import { Provider } from 'react-redux';
import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { addSettings, clearSettings } from '~/actions/settings';
import { selectServerRequest } from '~/actions/server';
import { createMessageActionStore, MessageActionProvider } from '~/containers/message/stores/MessageActionStore';
import { type IShareAttachment } from '~/definitions/IAttachment';
import database from '~/lib/database';
import SlashCommand from '~/lib/database/model/SlashCommand';
import appSchema from '~/lib/database/schema/app';
import { sendAttachments } from '~/lib/methods/sendFileMessage/sendAttachments';
import { runSlashCommand } from '~/lib/services/restApi';
import { TwoFactorCancelledError } from '~/lib/services/twoFactor/twoFactorCancelled';
import { initStore } from '~/lib/store/auxStore';
import { mockedStore } from '~/reducers/mockedStore';
import { ComposerProvider } from '../ComposerStore';
import { useAlsoSendThreadToChannel, useComposerAttachments, useMessageComposerApi } from '../context';
import { type IMessageComposerRef } from '../interfaces';
import { MessageComposerContainer } from '../MessageComposerContainer';

jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('~/lib/methods/sendFileMessage/sendAttachments', () => ({ sendAttachments: jest.fn() }));
jest.mock('~/lib/services/restApi', () => ({ runSlashCommand: jest.fn() }));
jest.mock('~/lib/methods/draftMessage', () => ({
	loadDraftMessage: () => Promise.resolve(''),
	saveDraftMessage: () => Promise.resolve()
}));
jest.mock('~/lib/database/services/Message', () => ({
	getMessageById: () => Promise.resolve({ id: 'message', msg: 'message being edited' })
}));

type TMessageActions = ReturnType<ReturnType<typeof createMessageActionStore>['getState']>['actions'];

const photo = {
	filename: 'photo.jpg',
	mime: 'image/jpeg',
	path: 'file:///photo.jpg',
	size: 1,
	canUpload: true
} as IShareAttachment;
const commandFailed = 'Something went wrong while executing command: /shrug';

const createDatabaseWithCommands = async (...commands: string[]) => {
	const adapter = new LokiJSAdapter({
		schema: appSchema,
		useWebWorker: false,
		useIncrementalIndexedDB: false,
		extraLokiOptions: { autosave: false }
	});
	const db = new Database({ adapter, modelClasses: [SlashCommand] }) as typeof database.active;
	await db.write(async () => {
		const slashCommands = db.get('slash_commands');
		await db.batch(
			commands.map(id =>
				slashCommands.prepareCreate(record => {
					record._raw = sanitizedRaw({ id, app_id: `${id}-app` }, slashCommands.schema);
				})
			)
		);
	});
	return db;
};

let composerApi: ReturnType<typeof useMessageComposerApi>;
let alsoSendsThreadToChannel: boolean;
let composerAttachments: IShareAttachment[];

const ComposerProbe = () => {
	composerApi = useMessageComposerApi();
	alsoSendsThreadToChannel = useAlsoSendThreadToChannel();
	composerAttachments = useComposerAttachments();
	return null;
};

const renderComposer = async (tmid?: string) => {
	const composer = createRef<IMessageComposerRef>();
	const onSendMessage = jest.fn();
	const messageActionStore = createMessageActionStore();
	const { unmount } = render(
		<Provider store={mockedStore}>
			<MessageActionProvider store={messageActionStore}>
				<ComposerProvider rid='room' tmid={tmid} t='c' roomTitle='general' onSendMessage={onSendMessage}>
					<MessageComposerContainer ref={composer}>
						<ComposerProbe />
					</MessageComposerContainer>
				</ComposerProvider>
			</MessageActionProvider>
		</Provider>
	);
	await act(async () => {});
	const type = (text: string) => fireEvent.changeText(screen.getByTestId(`message-composer-input${tmid ? '-thread' : ''}`), text);
	return {
		composerText: () => composer.current?.getText(),
		messageActions: messageActionStore.getState().actions,
		onSendMessage,
		type,
		unmount,
		send: (text: string) => {
			type(text);
			fireEvent.press(screen.getByTestId('message-composer-send'));
		}
	};
};

const waitForReturnedText = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 400)));

const holdCommand = () => {
	let fail: (error: Error) => void = () => {};
	jest.mocked(runSlashCommand).mockReturnValueOnce(
		new Promise((_resolve, reject) => {
			fail = reject;
		})
	);
	return {
		started: () => waitFor(() => expect(runSlashCommand).toHaveBeenCalledTimes(1)),
		reject: () => act(async () => fail(new Error('Network request failed'))),
		fail: async (error: Error = new Error('Network request failed')) => {
			await act(async () => fail(error));
			await waitForReturnedText();
		}
	};
};

const allowUnrecognizedCommands = (allowed: boolean) =>
	mockedStore.dispatch(addSettings({ Message_AllowUnrecognizedSlashCommand: allowed }));

beforeEach(async () => {
	jest
		.mocked(runSlashCommand)
		.mockReset()
		.mockResolvedValue({ success: true } as never);
	jest.spyOn(Alert, 'alert').mockImplementation(() => {});
	jest.replaceProperty(database, 'active', await createDatabaseWithCommands('help', 'shrug'));
	mockedStore.dispatch(selectServerRequest('https://open.rocket.chat', '8.0.0'));
	mockedStore.dispatch(clearSettings());
	initStore(mockedStore);
});

afterEach(() => {
	jest.useRealTimers();
	jest.restoreAllMocks();
});

describe('sending text that starts with a slash', () => {
	it('runs an exact command with its params and leaves the composer empty', async () => {
		const { send, composerText, onSendMessage } = await renderComposer('thread');

		send('/shrug  first line\nsecond line');

		await waitFor(() =>
			expect(runSlashCommand).toHaveBeenCalledWith('shrug', 'room', 'first line\nsecond line', expect.any(String), 'thread')
		);
		expect(composerText()).toBe('');
		expect(onSendMessage).not.toHaveBeenCalled();
		expect(Alert.alert).not.toHaveBeenCalled();
	});

	it('ends the command name at a line break', async () => {
		const { send } = await renderComposer();

		send('/shrug\nhello');

		await waitFor(() => expect(runSlashCommand).toHaveBeenCalledWith('shrug', 'room', 'hello', expect.any(String), undefined));
	});

	it.each(['/ text', '/'])('posts "%s" as a message even when unrecognized commands are not allowed', async text => {
		allowUnrecognizedCommands(false);
		const { send, onSendMessage } = await renderComposer();

		send(text);

		await waitFor(() => expect(onSendMessage).toHaveBeenCalledWith(text, false));
		expect(runSlashCommand).not.toHaveBeenCalled();
	});

	it('shows an error and keeps the text of a partial command name when unrecognized commands are not allowed', async () => {
		allowUnrecognizedCommands(false);
		const { send, composerText, onSendMessage } = await renderComposer();

		send('/hel foo');

		await waitFor(() => expect(composerText()).toBe('/hel foo'));
		expect(Alert.alert).toHaveBeenCalledWith('', 'No such command: /hel', expect.anything(), expect.anything());
		expect(runSlashCommand).not.toHaveBeenCalled();
		expect(onSendMessage).not.toHaveBeenCalled();
	});

	it('posts an unknown command as a message while the commands of the Workspace are not loaded', async () => {
		allowUnrecognizedCommands(false);
		jest.replaceProperty(database, 'active', await createDatabaseWithCommands());
		const { send, onSendMessage } = await renderComposer();

		send('/shrug foo');

		await waitFor(() => expect(onSendMessage).toHaveBeenCalledWith('/shrug foo', false));
	});

	it.each([
		['the Workspace allows unrecognized commands', () => allowUnrecognizedCommands(true)],
		['the Workspace does not send the setting', () => {}]
	])('posts a partial command name as a message when %s', async (_title, configureWorkspace) => {
		configureWorkspace();
		const { send, onSendMessage } = await renderComposer();

		send('/hel foo');

		await waitFor(() => expect(onSendMessage).toHaveBeenCalledWith('/hel foo', false));
		expect(runSlashCommand).not.toHaveBeenCalled();
	});
});

describe('when a command fails', () => {
	it('shows an error and returns the text to the empty composer', async () => {
		const command = holdCommand();
		const { send, composerText, onSendMessage } = await renderComposer();
		send('/shrug foo');
		await command.started();
		expect(composerText()).toBe('');

		await command.fail();

		expect(composerText()).toBe('/shrug foo');
		expect(Alert.alert).toHaveBeenCalledWith('', commandFailed, expect.anything(), expect.anything());
		expect(onSendMessage).not.toHaveBeenCalled();
	});

	it('keeps text typed while the command was running', async () => {
		const command = holdCommand();
		const { send, type, composerText } = await renderComposer();
		send('/shrug foo');
		await command.started();
		type('next message');

		await command.fail();

		expect(composerText()).toBe('next message');
		expect(Alert.alert).toHaveBeenCalledWith('', commandFailed, expect.anything(), expect.anything());
	});

	it.each([
		['a file was attached', () => composerApi.addAttachments([photo])],
		['a message was quoted', (actions: TMessageActions) => actions.requestQuote('message')]
	])('does not put the text into a composer where %s meanwhile', async (_title, fillComposer) => {
		const command = holdCommand();
		const { send, composerText, messageActions } = await renderComposer();
		send('/shrug foo');
		await command.started();
		await act(async () => fillComposer(messageActions));

		await command.fail();

		expect(composerText()).toBe('');
	});

	it('returns the text with "Also send to channel" still on', async () => {
		const command = holdCommand();
		const { send, composerText } = await renderComposer('thread');
		await act(async () => composerApi.setAlsoSendThreadToChannel(true));
		send('/shrug foo');
		await command.started();

		await command.fail();

		expect(composerText()).toBe('/shrug foo');
		expect(alsoSendsThreadToChannel).toBe(true);
	});

	it('leaves "Also send to channel" off for text typed while the command was running', async () => {
		const command = holdCommand();
		const { send, type } = await renderComposer('thread');
		await act(async () => composerApi.setAlsoSendThreadToChannel(true));
		send('/shrug foo');
		await command.started();
		type('next message');

		await command.fail();

		expect(alsoSendsThreadToChannel).toBe(false);
	});

	it('returns the text without an error when the user cancels two-factor authentication', async () => {
		const command = holdCommand();
		const { send, composerText } = await renderComposer();
		send('/shrug foo');
		await command.started();

		await command.fail(new TwoFactorCancelledError());

		expect(composerText()).toBe('/shrug foo');
		expect(Alert.alert).not.toHaveBeenCalled();
	});

	it('returns the text once a message edit that started meanwhile ends', async () => {
		const command = holdCommand();
		const { send, composerText, messageActions } = await renderComposer();
		send('/shrug foo');
		await command.started();
		await act(async () => messageActions.requestEditing('message'));
		await command.fail();
		expect(composerText()).toBe('message being edited');

		await act(async () => messageActions.setQuoteMessageIds([]));
		expect(composerText()).toBe('');
		await waitForReturnedText();

		expect(composerText()).toBe('/shrug foo');
	});

	it('waits for the native input to clear again when another message was sent before the text returned', async () => {
		const command = holdCommand();
		const { send, composerText } = await renderComposer();
		send('/shrug foo');
		await command.started();
		jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
		send('first message');
		await command.reject();
		await act(async () => jest.advanceTimersByTime(200));
		send('second message');

		await act(async () => jest.advanceTimersByTime(200));
		expect(composerText()).toBe('');
		await act(async () => jest.advanceTimersByTime(200));

		expect(composerText()).toBe('/shrug foo');
	});

	it.each([
		['before', ['file', 'command']],
		['after', ['command', 'file']]
	])('does not add the text to a file that comes back %s it', async (_title, returnOrder) => {
		const command = holdCommand();
		let returnFile = () => {};
		jest.mocked(sendAttachments).mockReturnValueOnce(
			new Promise(resolve => {
				returnFile = () => resolve([photo]);
			})
		);
		const { send, composerText, messageActions } = await renderComposer();
		await act(async () => composerApi.addAttachments([photo]));
		fireEvent.press(screen.getByTestId('message-composer-send'));
		await waitFor(() => expect(sendAttachments).toHaveBeenCalled());
		send('/shrug foo');
		await command.started();
		await act(async () => messageActions.requestEditing('message'));
		const returnToComposer = { file: () => act(async () => returnFile()), command: command.reject };
		for (const returned of returnOrder as (keyof typeof returnToComposer)[]) {
			await returnToComposer[returned]();
		}

		await act(async () => messageActions.setQuoteMessageIds([]));
		await waitForReturnedText();

		expect(composerText()).toBe('');
		expect(composerAttachments).toHaveLength(1);
	});

	it('does not put the text into the composer of another Room', async () => {
		const command = holdCommand();
		const firstRoom = await renderComposer();
		firstRoom.send('/shrug foo');
		await command.started();
		firstRoom.unmount();
		const otherRoom = await renderComposer();

		await command.fail();

		expect(otherRoom.composerText()).toBe('');
		expect(Alert.alert).toHaveBeenCalledWith('', commandFailed, expect.anything(), expect.anything());
	});
});
