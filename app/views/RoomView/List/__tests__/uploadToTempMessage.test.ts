import { messagesStatus } from '~/lib/constants/messagesStatus';
import { type IUpload } from '~/definitions/IUpload';
import { uploadToTempMessage } from '../uploadToTempMessage';

const author = { _id: 'u1', username: 'john', name: 'John' };
const ts = new Date('2026-12-04T10:00:00Z');

const upload = (extra: Partial<IUpload>): IUpload & { id: string } => ({
	id: '/tmp/a-rid1',
	path: '/tmp/a',
	name: 'a',
	size: 10,
	ts,
	subscription: { id: 'rid1' },
	...extra
});

describe('uploadToTempMessage', () => {
	it('builds a Temp Message authored by the current user, keeping caption, thread and timestamp', () => {
		const message = uploadToTempMessage(upload({ type: 'image/png', msg: 'caption', tmid: 'tmid1' }), author);

		expect(message).toMatchObject({
			id: '/tmp/a-rid1',
			rid: 'rid1',
			tmid: 'tmid1',
			msg: 'caption',
			ts,
			u: author,
			status: messagesStatus.TEMP,
			unread: true
		});
	});

	it('gives an upload saved without a send time the same time on every rebuild', () => {
		const first = uploadToTempMessage(upload({ type: 'image/png', ts: undefined }), author);
		const second = uploadToTempMessage(upload({ type: 'image/png', ts: undefined }), author);

		expect(second.ts).toBe(first.ts);
	});

	it('renders an image from the local file with its picked dimensions', () => {
		const [attachment] = uploadToTempMessage(upload({ type: 'image/png', width: 30, height: 20 }), author).attachments!;

		expect(attachment).toMatchObject({
			image_url: 'file:///tmp/a',
			image_type: 'image/png',
			image_dimensions: { width: 30, height: 20 }
		});
	});

	it('keeps a path that already is a file uri', () => {
		const [attachment] = uploadToTempMessage(upload({ type: 'image/png', path: 'file:///tmp/b' }), author).attachments!;

		expect(attachment.image_url).toBe('file:///tmp/b');
	});

	it('keeps an Android content uri from the document picker', () => {
		const path = 'content://com.android.providers.media.documents/document/image%3A12';
		const [attachment] = uploadToTempMessage(upload({ type: 'image/png', path }), author).attachments!;

		expect(attachment.image_url).toBe(path);
	});

	it.each([
		['video/mp4', 'video_url'],
		['audio/m4a', 'audio_url']
	])('renders %s through %s', (type, key) => {
		const [attachment] = uploadToTempMessage(upload({ type }), author).attachments!;

		expect(attachment).toMatchObject({ [key]: 'file:///tmp/a' });
		expect(attachment.image_url).toBeUndefined();
	});

	it('renders any other type as a file linking to the local file', () => {
		const [attachment] = uploadToTempMessage(upload({ type: 'application/pdf', name: 'doc.pdf' }), author).attachments!;

		expect(attachment).toMatchObject({ type: 'file', title: 'doc.pdf', title_link: 'file:///tmp/a' });
	});

	it('links the cached copy once the upload filled the media cache, keeping the picked file as the image', () => {
		const [attachment] = uploadToTempMessage(
			upload({ type: 'image/png', fileId: 'file-1', cachedFileUri: 'file:///documents/file-1/a.png' }),
			author
		).attachments!;

		expect(attachment).toMatchObject({ image_url: 'file:///tmp/a', title_link: 'file:///documents/file-1/a.png' });
	});

	it('carries the uploaded file id once the server returned it', () => {
		expect(uploadToTempMessage(upload({ type: 'image/png', fileId: 'file-1' }), author).file).toEqual({ _id: 'file-1' });
		expect(uploadToTempMessage(upload({ type: 'image/png' }), author).file).toBeUndefined();
	});
});
