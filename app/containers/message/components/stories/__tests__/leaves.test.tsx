import { generateSnapshots } from '~/.rnstorybook/generateSnapshots';
import * as attachments from '../Attachments.stories';
import * as broadcast from '../Broadcast.stories';
import * as callButton from '../CallButton.stories';
import * as collapsibleQuote from '../CollapsibleQuote.stories';
import * as content from '../Content.stories';
import * as discussion from '../Discussion.stories';
import * as emoji from '../Emoji.stories';
import * as image from '../Image.stories';
import * as location from '../Location.stories';
import * as messageAvatar from '../MessageAvatar.stories';
import * as reactions from '../Reactions.stories';
import * as repliedThread from '../RepliedThread.stories';
import * as thread from '../Thread.stories';
import * as time from '../Time.stories';
import * as urls from '../Urls.stories';
import * as user from '../User.stories';
import * as edited from '../RightIcons/Edited.stories';
import * as encrypted from '../RightIcons/Encrypted.stories';
import * as messageError from '../RightIcons/MessageError.stories';
import * as pinned from '../RightIcons/Pinned.stories';
import * as readReceipt from '../RightIcons/ReadReceipt.stories';
import * as translated from '../RightIcons/Translated.stories';

jest.mock('~/lib/methods/handleMediaDownload.ts', () => ({
	...jest.requireActual('~/lib/methods/handleMediaDownload.ts'),
	getMediaCache: jest.fn(() => Promise.resolve({ exists: false })),
	downloadMediaFile: jest.fn(() => Promise.resolve('')),
	isDownloadActive: jest.fn(() => false)
}));

generateSnapshots(attachments);
generateSnapshots(broadcast);
generateSnapshots(callButton);
generateSnapshots(collapsibleQuote);
generateSnapshots(content);
generateSnapshots(discussion);
generateSnapshots(emoji);
generateSnapshots(image);
generateSnapshots(location);
generateSnapshots(messageAvatar);
generateSnapshots(reactions);
generateSnapshots(repliedThread);
generateSnapshots(thread);
generateSnapshots(time);
generateSnapshots(urls);
generateSnapshots(user);
generateSnapshots(edited);
generateSnapshots(encrypted);
generateSnapshots(messageError);
generateSnapshots(pinned);
generateSnapshots(readReceipt);
generateSnapshots(translated);
