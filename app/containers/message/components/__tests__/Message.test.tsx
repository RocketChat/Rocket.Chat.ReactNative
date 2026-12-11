import { generateSnapshots } from '~/.rnstorybook/generateSnapshots';
import * as stories from '../stories/Message.stories';

jest.mock('~/lib/methods/handleMediaDownload.ts', () => ({
	downloadMediaFile: jest.fn(),
	getCachedMediaUri: jest.fn(() => null),
	getMediaCache: jest.fn(),
	isDownloadActive: jest.fn()
}));

jest.unmock('~/lib/hooks/useResponsiveLayout/useResponsiveLayout');

generateSnapshots(stories);
