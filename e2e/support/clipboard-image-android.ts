import { expect } from 'e2e';

import { adb } from './adb';
import { data } from './data';
import type { Fixtures } from './flows';
import { firstVisible, LONG_TIMEOUT, tapWhenUncovered } from './flows';

const CHROME_APP = 'com.android.chrome';
const COPIED_IMAGE_NAME = 'logo';
const COPIED_IMAGE_URL = `${data.server}/assets/${COPIED_IMAGE_NAME}.png`;
const FIRST_RUN_STEPS = 4;

const resetChrome = async () => {
	await adb('shell', 'pm', 'clear', CHROME_APP);
	await adb('shell', 'pm', 'grant', CHROME_APP, 'android.permission.POST_NOTIFICATIONS');
};

const openImageInChrome = async ({ device, screen }: Fixtures) => {
	await device.openLink(COPIED_IMAGE_URL, { app: CHROME_APP });
	const image = screen.getByLabel(COPIED_IMAGE_NAME, { exact: true });
	const firstRunButtons = [
		screen.getByText('Use without an account', { exact: true }),
		screen.getByText('Accept & continue', { exact: true }),
		screen.getByText('No thanks', { exact: true })
	];
	for (let step = 0; step < FIRST_RUN_STEPS; step += 1) {
		const shown = await firstVisible([image, ...firstRunButtons]);
		if (shown === image) {
			return image;
		}
		await tapWhenUncovered(shown);
	}
	await expect(image).toBeVisible({ timeout: LONG_TIMEOUT });
	return image;
};

export const copyImageInChrome = async (fixtures: Fixtures) => {
	await resetChrome();
	const image = await openImageInChrome(fixtures);
	await image.longPress();
	const copyImage = fixtures.screen.getByText('Copy image', { exact: true });
	await expect(copyImage).toBeVisible({ timeout: LONG_TIMEOUT });
	await copyImage.tap();
	await expect(copyImage).toBeHidden({ timeout: LONG_TIMEOUT });
};

type Box = { x: number; y: number; width: number; height: number };

const pasteMenuItemCenter = (input: Box) => ({
	x: input.x + input.height * 0.7,
	y: input.y - input.height * 0.37
});

export const pasteFromMenu = async ({ screen }: Fixtures, inputTestId: string) => {
	const input = screen.getByTestId(inputTestId);
	await input.longPress();
	const inputBox = await input.boundingBox();
	if (!inputBox) {
		throw new Error(`${inputTestId} has no bounding box to anchor the Paste menu to`);
	}
	await screen.tapAt(pasteMenuItemCenter(inputBox));
};

export const pasteWithKeyboardShortcut = async ({ screen }: Fixtures, inputTestId: string) => {
	const input = screen.getByTestId(inputTestId);
	await input.tap();
	await expect(input).toBeFocused({ timeout: LONG_TIMEOUT });
	await adb('shell', 'input', 'keycombination', 'KEYCODE_CTRL_LEFT', 'KEYCODE_V');
};
