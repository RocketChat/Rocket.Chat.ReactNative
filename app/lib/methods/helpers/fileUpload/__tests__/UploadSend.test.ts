import { Upload } from '../Upload';

type TRequestEvent = 'load' | 'error' | 'timeout' | 'abort';

class FakeRequest {
	status = 0;

	responseText = '';

	statusText = '';

	upload: { onprogress?: unknown } = {};

	onload?: () => void;

	onerror?: () => void;

	ontimeout?: () => void;

	onabort?: () => void;

	open = jest.fn();

	setRequestHeader = jest.fn();

	send = jest.fn();

	abort = jest.fn(() => this.finish('abort'));

	finish(event: TRequestEvent) {
		this[`on${event}`]?.();
	}
}

let request: FakeRequest;

beforeEach(() => {
	request = new FakeRequest();
	global.XMLHttpRequest = jest.fn(() => request) as unknown as typeof XMLHttpRequest;
	global.FormData = jest.requireActual('react-native/Libraries/Network/FormData').default;
});

const startUpload = () => {
	const upload = new Upload();
	upload.setupRequest('https://server/api/v1/rooms.media/rid', {});
	upload.appendFile({ name: 'file', uri: 'file:///cache/video.mp4', type: 'video/mp4', filename: 'video.mp4' });
	return { upload, sent: upload.send() };
};

const isSettled = async (promise: Promise<unknown>) => {
	const pending = Symbol('pending');
	const outcome = await Promise.race([
		promise.then(
			() => 'resolved',
			() => 'rejected'
		),
		new Promise(resolve => setTimeout(() => resolve(pending), 0))
	]);
	return outcome !== pending;
};

describe('Upload.send', () => {
	it('resolves with the parsed response when the server accepts the file', async () => {
		const { sent } = startUpload();
		request.status = 200;
		request.responseText = '{"file":{"_id":"file-id"}}';
		request.finish('load');
		await expect(sent).resolves.toEqual({ file: { _id: 'file-id' } });
	});

	it('fails when the server rejects the file', async () => {
		const { sent } = startUpload();
		request.status = 413;
		request.finish('load');
		await expect(sent).rejects.toThrow();
	});

	it('fails when the request errors', async () => {
		const { sent } = startUpload();
		request.finish('error');
		await expect(sent).rejects.toThrow();
	});

	it('fails when the request times out, so the upload can be retried', async () => {
		const { sent } = startUpload();
		request.finish('timeout');
		expect(await isSettled(sent)).toBe(true);
		await expect(sent).rejects.toThrow();
	});

	it('fails when the server answers with a body that is not JSON', async () => {
		const { sent } = startUpload();
		request.status = 200;
		request.responseText = '<html>Gateway</html>';
		request.finish('load');
		expect(await isSettled(sent)).toBe(true);
		await expect(sent).rejects.toThrow();
	});

	it('fails when the request is aborted by someone other than the app', async () => {
		const { sent } = startUpload();
		request.finish('abort');
		expect(await isSettled(sent)).toBe(true);
		await expect(sent).rejects.toThrow();
	});

	it('fails when the upload is cancelled', async () => {
		const { upload, sent } = startUpload();
		upload.cancel();
		await expect(sent).rejects.toThrow();
	});
});
