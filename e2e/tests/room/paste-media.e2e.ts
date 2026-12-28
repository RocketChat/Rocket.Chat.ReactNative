import { afterEach, test } from '~e2e/support/fixtures';
import { expect } from 'e2e';

import { openRoom } from '~e2e/support/appduct';
import { type Credentials, createRandomRoom, createUser, deleteCreatedUsers, get } from '~e2e/support/api';
import { copyImageInChrome, pasteFromMenu, pasteWithKeyboardShortcut } from '~e2e/support/clipboard-image-android';
import { expectVisible, type Fixtures, loginToApp, LONG_TIMEOUT, tapWhenVisible } from '~e2e/support/flows';
import { pasteIntoComposer } from '~e2e/support/room';
import { copyPhotoToClipboard } from '~e2e/support/share-extension';

afterEach(deleteCreatedUsers);

const COMPOSER_INPUT = 'message-composer-input';

interface HistoryMessage {
	u?: { username?: string };
	files?: { type?: string }[];
	attachments?: { image_url?: string }[];
}

const isImageMessage = (message: HistoryMessage) =>
	Boolean(
		message.files?.some(file => file.type?.startsWith('image/')) || message.attachments?.some(attachment => attachment.image_url)
	);

const hasImageMessageFrom = async (credentials: Credentials, roomId: string) => {
	const { messages } = await get(`channels.history?roomId=${roomId}&count=20`, credentials);
	return (messages as HistoryMessage[]).some(message => message.u?.username === credentials.username && isImageMessage(message));
};

test(
	'pastes an image copied from Photos as a composer attachment',
	{ tags: ['test-3'], platforms: ['ios'] },
	async ({ fixtures }) => {
		const { device } = fixtures;
		const user = await createUser();
		const room = await createRandomRoom(user);

		await loginToApp(fixtures, user);
		const rocketChatApp = await device.foregroundApp();

		await copyPhotoToClipboard(fixtures);
		await device.openApp(rocketChatApp.bundleId ?? rocketChatApp.name);
		await openRoom(fixtures, room.name);

		await pasteIntoComposer(fixtures);
		await expectVisible(fixtures, 'message-composer-attachment-0');
		await tapWhenVisible(fixtures, 'message-composer-send');

		await expect.poll(() => hasImageMessageFrom(user, room._id), { timeout: LONG_TIMEOUT }).toBe(true);
	}
);

const pastesImageCopiedInChrome = async (
	fixtures: Fixtures,
	paste: (fixtures: Fixtures, inputTestId: string) => Promise<void>
) => {
	const user = await createUser();
	const room = await createRandomRoom(user);

	await copyImageInChrome(fixtures);
	await loginToApp(fixtures, user);
	await openRoom(fixtures, room.name);

	await paste(fixtures, COMPOSER_INPUT);
	await expectVisible(fixtures, 'message-composer-attachment-0');
	await tapWhenVisible(fixtures, 'message-composer-send');

	await expect.poll(() => hasImageMessageFrom(user, room._id), { timeout: LONG_TIMEOUT }).toBe(true);
};

test(
	'pastes an image copied in Chrome as a composer attachment from the Paste menu',
	{ tags: ['test-8'], platforms: ['android'] },
	({ fixtures }) => pastesImageCopiedInChrome(fixtures, pasteFromMenu)
);

test(
	'pastes an image copied in Chrome as a composer attachment with Ctrl+V',
	{ tags: ['test-8'], platforms: ['android'] },
	({ fixtures }) => pastesImageCopiedInChrome(fixtures, pasteWithKeyboardShortcut)
);
