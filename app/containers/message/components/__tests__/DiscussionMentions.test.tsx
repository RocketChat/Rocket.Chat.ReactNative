import { type ReactElement } from 'react';
import { render, screen, waitFor } from '@testing-library/react-native';
import { EnrichedMarkdownText } from 'react-native-enriched-markdown';
import { Provider } from 'react-redux';

import { ComposerProvider } from '~/containers/MessageComposer/ComposerStore';
import { Quote } from '~/containers/MessageComposer/components/Quotes/Quote';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { type IUserChannel, type TAnyMessageModel } from '~/definitions/IMessage';
import { type TThreadModel } from '~/definitions/IThread';
import { getDiscussionChannels } from '~/lib/database/services/Discussion';
import { getMessageOrThreadMessageById } from '~/lib/database/services/Message';
import { mockedStore } from '~/reducers/mockedStore';
import ThreadItem from '~/views/ThreadMessagesView/Item';
import Audio from '../Attachments/Audio';
import CollapsibleQuote from '../Attachments/CollapsibleQuote';
import ImageContainer from '../Attachments/Image/Container';
import Reply from '../Attachments/Reply';
import Video from '../Attachments/Video';
import MarkdownContent from '../Content/MarkdownContent';
import PreviewContent from '../Content/PreviewContent';
import RepliedThread from '../RepliedThread';

jest.mock('~/lib/database/services/Discussion', () => ({ getDiscussionChannels: jest.fn() }));
jest.mock('~/lib/database/services/Message', () => ({
	getMessageById: jest.fn(),
	getMessageOrThreadMessageById: jest.fn()
}));
jest.mock('~/containers/MessageComposer/components/Buttons/BaseButton', () => ({ BaseButton: () => null }));
jest.mock('~/containers/AudioPlayer', () => ({ __esModule: true, default: () => null }));
jest.mock('~/lib/hooks/useAltTextSupported', () => ({ useAltTextSupported: () => false }));
jest.mock('~/containers/message/hooks/useMediaAutoDownload', () => ({
	useMediaAutoDownload: ({ file }: { file: object }) => ({
		status: 'to-download',
		onPress: jest.fn(),
		fileUri: 'https://example.com/file',
		currentFile: file
	})
}));
jest.mock('~/containers/ThreadDetails', () => ({ __esModule: true, default: () => null }));

const DISCUSSION_NAME = 'oBQqALQgLGiATgdHp';
const TEXT = `see #${DISCUSSION_NAME} and #general`;
const discussion: IUserChannel = { _id: 'd1', name: DISCUSSION_NAME, fname: 'Release planning' };
const general: IUserChannel = { _id: 'c1', name: 'general', fname: 'general' };
const channels = [general, discussion];
const quoteAttachment = { text: TEXT, message_link: 'https://open.rocket.chat/channel/general?msg=quoted-1' };

const mockGetDiscussionChannels = jest.mocked(getDiscussionChannels);

const renderInMessage = (element: ReactElement, message: Partial<TAnyMessageModel> = {}) =>
	render(
		<Provider store={mockedStore}>
			<MessageRoomProvider>
				<MessageProvider item={{ id: 'message-1', ...message } as TAnyMessageModel}>{element}</MessageProvider>
			</MessageRoomProvider>
		</Provider>
	);

beforeEach(() => {
	jest.clearAllMocks();
	mockGetDiscussionChannels.mockResolvedValue([]);
});

describe('previews of a message that carries its channels', () => {
	afterEach(() => {
		expect(mockGetDiscussionChannels).not.toHaveBeenCalled();
	});

	it('names the discussion in the composer quote', async () => {
		jest.mocked(getMessageOrThreadMessageById).mockResolvedValue({ id: 'quoted-1', msg: TEXT, channels } as never);
		renderInMessage(
			<ComposerProvider roomTitle='general'>
				<Quote messageId='quoted-1' />
			</ComposerProvider>
		);

		expect(await screen.findByText('see #Release planning and #general')).toBeTruthy();
	});

	it('names the discussion in a thread message shown in the parent room', () => {
		renderInMessage(<PreviewContent />, { msg: TEXT, channels });

		expect(screen.getByText('see #Release planning and #general')).toBeTruthy();
	});

	it('names the discussion in the threads list', () => {
		const thread = { id: 'thread-1', msg: TEXT, channels, u: { username: 'alice' } } as unknown as TThreadModel;
		renderInMessage(
			<ThreadItem item={thread} useRealName={false} user={{ id: 'u1' }} onPress={jest.fn()} toggleFollowThread={jest.fn()} />
		);

		expect(screen.getByText('see #Release planning and #general')).toBeTruthy();
	});
});

describe('texts that arrive without channels', () => {
	it.each([
		['a quote', <Reply attachment={quoteAttachment} />],
		['a collapsible quote', <CollapsibleQuote attachment={{ ...quoteAttachment, title: 'Quote', collapsed: false }} />]
	])('names the discussion in %s from the quoted message, leaving #general as plain text', async (_, element) => {
		mockGetDiscussionChannels.mockResolvedValue([discussion]);
		renderInMessage(element);

		await waitFor(() =>
			expect(screen.UNSAFE_getByType(EnrichedMarkdownText).props.markdown).toBe(
				'see [**Release planning**](<channel://d1>) and \\#general'
			)
		);
		expect(mockGetDiscussionChannels).toHaveBeenCalledWith([DISCUSSION_NAME], 'quoted-1');
	});

	it.each([
		['an audio', <Audio file={{}} msg={TEXT} />],
		['a video', <Video file={{}} msg={TEXT} />],
		['an image', <ImageContainer file={{}} msg={TEXT} />],
		['a file', <Reply attachment={{ description: TEXT }} />]
	])('names the discussion in the caption of %s', async (_, element) => {
		mockGetDiscussionChannels.mockResolvedValue([discussion]);
		renderInMessage(element);

		await waitFor(() =>
			expect(screen.UNSAFE_getByType(EnrichedMarkdownText).props.markdown).toBe(
				'see [**Release planning**](<channel://d1>) and \\#general'
			)
		);
	});

	it('names the discussion in a caption from the channels of its message', () => {
		renderInMessage(<Reply attachment={{ description: TEXT }} />, { channels });

		expect(screen.UNSAFE_getByType(EnrichedMarkdownText).props.markdown).toBe(
			'see [**Release planning**](<channel://d1>) and \\#general'
		);
		expect(mockGetDiscussionChannels).not.toHaveBeenCalled();
	});

	it('names the discussion in the header of a thread reply from the thread parent', async () => {
		mockGetDiscussionChannels.mockResolvedValue([discussion]);
		renderInMessage(<RepliedThread isHeader />, { tmid: 'thread-1', tmsg: TEXT });

		expect(await screen.findByText('see #Release planning and #general')).toBeTruthy();
		expect(mockGetDiscussionChannels).toHaveBeenCalledWith([DISCUSSION_NAME], 'thread-1');
	});

	it('names the discussion in a message the server has not confirmed yet', async () => {
		mockGetDiscussionChannels.mockResolvedValue([discussion]);
		renderInMessage(<MarkdownContent />, { msg: TEXT });

		await waitFor(() =>
			expect(screen.UNSAFE_getByType(EnrichedMarkdownText).props.markdown).toBe(
				'see [**Release planning**](<channel://d1>) and \\#general'
			)
		);
	});

	it('names the discussion in the threads list from the stored thread parent', async () => {
		mockGetDiscussionChannels.mockResolvedValue([discussion]);
		const thread = { id: 'thread-1', msg: TEXT, u: { username: 'alice' } } as unknown as TThreadModel;
		renderInMessage(
			<ThreadItem item={thread} useRealName={false} user={{ id: 'u1' }} onPress={jest.fn()} toggleFollowThread={jest.fn()} />
		);

		expect(await screen.findByText('see #Release planning and #general')).toBeTruthy();
		expect(mockGetDiscussionChannels).toHaveBeenCalledWith([DISCUSSION_NAME], 'thread-1');
	});

	it.each([
		['a quote', Reply],
		['a collapsible quote', CollapsibleQuote]
	])('shows a numeric text in %s', (_, Attachment) => {
		renderInMessage(<Attachment attachment={{ text: 123 as unknown as string, title: 'Quote', collapsed: false }} />);

		expect(screen.UNSAFE_getByType(EnrichedMarkdownText).props.markdown).toBe('123');
	});

	it('keeps the ID when the app does not know the discussion', async () => {
		renderInMessage(<RepliedThread isHeader />, { tmid: 'thread-1', tmsg: TEXT });

		expect(await screen.findByText(`see #${DISCUSSION_NAME} and #general`)).toBeTruthy();
	});
});
