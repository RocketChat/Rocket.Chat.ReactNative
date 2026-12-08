import { fireEvent, render, screen } from '@testing-library/react-native';

import { ActionsButton } from '../ActionsButton';

jest.mock('~/containers/MessageComposer/hooks/useComposerAppActionOptions', () => ({
	useComposerAppActionOptions: () => [
		{ title: 'Summarize', icon: 'stars', onPress: jest.fn() },
		{ title: 'Translate', icon: 'apps', onPress: jest.fn() }
	]
}));

const mockShowActionSheet = jest.fn();
const mockHideActionSheet = jest.fn();
let mockPermissionToUpload = false;
let mockIsDocumentScannerAvailable = false;
const mockScanDocument = jest.fn();
jest.mock('~/containers/ActionSheet/Provider', () => ({
	useActionSheet: () => ({ showActionSheet: mockShowActionSheet, hideActionSheet: mockHideActionSheet })
}));

jest.mock('~/containers/MessageComposer/ComposerStore', () => ({
	useComposerRid: () => 'rid-1',
	useComposerTmid: () => 'tmid-1',
	useComposerType: () => 'c'
}));

jest.mock('~/containers/MessageComposer/context', () => {
	const ReactActual = jest.requireActual('react');
	return {
		MessageInnerContext: ReactActual.createContext({
			closeEmojiKeyboardAndAction: (action: Function, params: unknown) => action(params)
		})
	};
});

jest.mock('~/containers/MessageComposer/hooks/useCanUploadFile', () => ({
	useCanUploadFile: () => mockPermissionToUpload
}));
jest.mock('~/containers/MessageComposer/hooks/useChooseMedia', () => ({
	useChooseMedia: () => ({
		takePhoto: jest.fn(),
		takeVideo: jest.fn(),
		chooseFromLibrary: jest.fn(),
		chooseFile: jest.fn(),
		scanDocument: mockScanDocument,
		isDocumentScannerAvailable: mockIsDocumentScannerAvailable
	})
}));
jest.mock('~/lib/hooks/usePermissions', () => ({ usePermissions: () => [false] }));
jest.mock('~/lib/hooks/useMasterDetail', () => ({ useMasterDetail: () => false }));
jest.mock('~/lib/database/services/Subscription', () => ({ getSubscriptionByRoomId: jest.fn() }));

jest.mock('../BaseButton', () => {
	const ReactActual = jest.requireActual('react');
	return {
		BaseButton: ({ onPress, testID }: { onPress: () => void; testID: string }) =>
			ReactActual.createElement('BaseButton', { onPress, testID })
	};
});

const openSheet = () => {
	render(<ActionsButton />);
	fireEvent.press(screen.getByTestId('message-composer-actions'));
	return mockShowActionSheet.mock.calls[0][0].options as { title: string }[];
};

describe('ActionsButton', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockPermissionToUpload = false;
		mockIsDocumentScannerAvailable = false;
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('lists app actions after the built-in ones', () => {
		const options = openSheet();

		expect(options.map(option => option.title)).toEqual(['Create discussion', 'Summarize', 'Translate']);
	});

	it('AC1: lists Scan document directly after Choose file with upload permission and an available scanner', () => {
		mockPermissionToUpload = true;
		mockIsDocumentScannerAvailable = true;
		const options = openSheet();

		expect(options.map(option => option.title)).toEqual([
			'Take a photo',
			'Take a video',
			'Choose from library',
			'Choose file',
			'Scan document',
			'Create discussion',
			'Summarize',
			'Translate'
		]);
	});

	it('AC2: hides Scan document without upload permission even when the scanner is available', () => {
		mockPermissionToUpload = false;
		mockIsDocumentScannerAvailable = true;
		const options = openSheet();

		expect(options.map(option => option.title)).not.toContain('Scan document');
		expect(options.map(option => option.title)).toEqual(['Create discussion', 'Summarize', 'Translate']);
	});

	it('AC2: hides Scan document when the scanner is unavailable even with upload permission', () => {
		mockPermissionToUpload = true;
		mockIsDocumentScannerAvailable = false;
		const options = openSheet();

		expect(options.map(option => option.title)).toEqual([
			'Take a photo',
			'Take a video',
			'Choose from library',
			'Choose file',
			'Create discussion',
			'Summarize',
			'Translate'
		]);
	});

	it('AC3: pressing Scan document hides the sheet then calls scanDocument after 550 ms', () => {
		jest.useFakeTimers();
		mockPermissionToUpload = true;
		mockIsDocumentScannerAvailable = true;
		const options = openSheet() as { title: string; onPress: () => void }[];
		const scan = options.find(option => option.title === 'Scan document');
		expect(scan).toBeDefined();

		scan!.onPress();

		expect(mockHideActionSheet).toHaveBeenCalledTimes(1);
		expect(mockScanDocument).not.toHaveBeenCalled();
		jest.advanceTimersByTime(549);
		expect(mockScanDocument).not.toHaveBeenCalled();
		jest.advanceTimersByTime(1);
		expect(mockScanDocument).toHaveBeenCalledTimes(1);
	});
});
