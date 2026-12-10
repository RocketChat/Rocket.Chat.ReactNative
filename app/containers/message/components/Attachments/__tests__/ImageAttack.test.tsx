import { render } from '@testing-library/react-native';

import ImageContainer from '../Image/Container';

const REMOTE_URL = 'https://open.rocket.chat/file-upload/img.png?rc_token=token&rc_uid=user';
const LOCAL_FILE = 'file:///documents/open.rocket.chat/msg/img.png';

const mockDownload = jest.fn();
const mockMessageImage = jest.fn((_props: { uri: string; status: string; encrypted?: boolean }) => null);

jest.mock('~/containers/message/hooks/useMediaAutoDownload', () => ({
	useMediaAutoDownload: () => mockDownload()
}));
jest.mock('~/containers/message/components/Attachments/Image/Image', () => ({
	MessageImage: (props: { uri: string; status: string; encrypted?: boolean }) => mockMessageImage(props)
}));
jest.mock('~/containers/message/components/Attachments/Image/Button', () => ({
	Button: ({ children }: { children: any }) => children
}));
jest.mock('~/containers/markdown', () => () => null);
jest.mock('~/containers/AltTextLabel', () => () => null);
jest.mock('~/containers/message/components/WidthAwareView', () => ({
	WidthAwareView: ({ children }: { children: any }) => children
}));
jest.mock('~/containers/message/stores/MessageRoomStore', () => ({
	useMessageUser: () => ({ username: 'user' }),
	useRid: () => 'rid'
}));
jest.mock('~/containers/message/stores/MessageStore', () => ({
	useMessageId: () => 'msg'
}));
jest.mock('~/lib/hooks/useAltTextSupported', () => ({
	useAltTextSupported: () => false
}));

const lastProps = () => mockMessageImage.mock.lastCall?.[0];
const element = () => <ImageContainer file={{ image_url: '/img.png' } as any} showAttachment={jest.fn()} />;

const hookResult = (overrides: Record<string, unknown>) => ({
	status: 'downloaded',
	onPress: jest.fn(),
	url: REMOTE_URL,
	isEncrypted: false,
	currentFile: { title_link: LOCAL_FILE },
	...overrides
});

describe('ImageContainer uri attack', () => {
	beforeEach(() => mockMessageImage.mockClear());

	it('downloaded with an empty-string title_link falls back to url (not an empty uri)', () => {
		mockDownload.mockReturnValue(hookResult({ currentFile: { title_link: '' } }));
		render(element());

		expect(lastProps()?.uri).toBe(REMOTE_URL);
	});

	it('downloaded with title_link null falls back to url', () => {
		mockDownload.mockReturnValue(hookResult({ currentFile: { title_link: null } }));
		render(element());

		expect(lastProps()?.uri).toBe(REMOTE_URL);
	});

	it('downloaded with a currentFile that has no title_link key falls back to url', () => {
		mockDownload.mockReturnValue(hookResult({ currentFile: {} }));
		render(element());

		expect(lastProps()?.uri).toBe(REMOTE_URL);
	});

	it('downloaded with currentFile undefined does not crash and falls back to url', () => {
		mockDownload.mockReturnValue(hookResult({ currentFile: undefined }));
		render(element());

		expect(lastProps()?.uri).toBe(REMOTE_URL);
	});

	it('to-download with currentFile undefined keeps the remote url', () => {
		mockDownload.mockReturnValue(hookResult({ status: 'to-download', currentFile: undefined }));
		render(element());

		expect(lastProps()?.uri).toBe(REMOTE_URL);
	});

	it('encrypted image downloaded uses the local decrypted file and forwards status/encrypted unchanged', () => {
		mockDownload.mockReturnValue(hookResult({ isEncrypted: false, currentFile: { title_link: LOCAL_FILE, e2e: 'done' } }));
		render(element());

		expect(lastProps()).toEqual(expect.objectContaining({ uri: LOCAL_FILE, status: 'downloaded', encrypted: false }));
	});

	it('status transition downloaded -> to-download switches back to the remote url', () => {
		mockDownload.mockReturnValue(hookResult({}));
		const view = render(element());
		expect(lastProps()?.uri).toBe(LOCAL_FILE);

		mockDownload.mockReturnValue(hookResult({ status: 'to-download' }));
		view.rerender(element());
		expect(lastProps()?.uri).toBe(REMOTE_URL);
	});

	it('status transition loading -> downloaded switches to the local file', () => {
		mockDownload.mockReturnValue(hookResult({ status: 'loading', currentFile: { title_link: '/file-upload/img.png' } }));
		const view = render(element());
		expect(lastProps()?.uri).toBe(REMOTE_URL);

		mockDownload.mockReturnValue(hookResult({}));
		view.rerender(element());
		expect(lastProps()?.uri).toBe(LOCAL_FILE);
	});

	it('base64 image downloaded without title_link shows the base64 url', () => {
		const base64 = 'data:image/png;base64,iVBORw0KGgo=';
		mockDownload.mockReturnValue(hookResult({ url: base64, currentFile: { image_url: base64 } }));
		render(element());

		expect(lastProps()?.uri).toBe(base64);
	});
});
