import { type AccessibilityActionEvent } from 'react-native';
import { fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import UploadStatus, { type IUploadStatus, UploadStatusContext, useUploadAccessibility } from '../UploadStatus';

jest.mock('~/i18n', () => ({
	__esModule: true,
	default: { t: (key: string, options?: { progress?: number }) => (options ? `${key} ${options.progress}` : key) }
}));

const statusWith = (status: Partial<IUploadStatus>): IUploadStatus => ({
	progress: 0,
	error: false,
	onCancel: jest.fn(),
	onRetry: jest.fn(),
	...status
});

const actionEvent = (actionName: string) => ({ nativeEvent: { actionName } }) as AccessibilityActionEvent;

const renderAccessibility = (value: IUploadStatus) =>
	renderHook(() => useUploadAccessibility(), {
		wrapper: ({ children }) => <UploadStatusContext value={value}>{children}</UploadStatusContext>
	}).result.current;

const renderStatus = (status: Partial<IUploadStatus>) => {
	const value = statusWith(status);
	render(
		<UploadStatusContext value={value}>
			<UploadStatus />
		</UploadStatusContext>
	);
	return value;
};

describe('UploadStatus', () => {
	it('renders nothing for a Message that is not an upload', () => {
		render(<UploadStatus />);

		expect(screen.toJSON()).toBeNull();
	});

	it('shows progress and cancels the upload', () => {
		const { onCancel } = renderStatus({ progress: 40 });

		expect(screen.getByTestId('upload-status-progress')).toBeTruthy();
		fireEvent.press(screen.getByRole('button', { name: 'Cancel_upload' }));
		expect(onCancel).toHaveBeenCalled();
	});

	it('offers retry and remove after a failed upload', () => {
		const { onRetry, onCancel } = renderStatus({ error: true });

		expect(screen.queryByTestId('upload-status-progress')).toBeNull();
		expect(screen.getByText('Error_uploading')).toBeTruthy();
		fireEvent.press(screen.getByRole('button', { name: 'Try_again' }));
		fireEvent.press(screen.getByRole('button', { name: 'Remove' }));
		expect(onRetry).toHaveBeenCalled();
		expect(onCancel).toHaveBeenCalled();
	});

	it('keeps cancel available once the file is fully uploaded', () => {
		renderStatus({ progress: 100 });

		expect(screen.getByTestId('upload-status-progress')).toBeTruthy();
		expect(screen.getByTestId('upload-status-cancel')).toBeTruthy();
	});

	it('gives screen readers the upload state and a cancel action while uploading', () => {
		const status = statusWith({ progress: 40 });
		const accessibility = renderAccessibility(status);

		expect(accessibility?.label).toBe('Uploading_progress 40');
		expect(accessibility?.actions).toEqual([{ name: 'cancelUpload', label: 'Cancel_upload' }]);
		accessibility?.onAction(actionEvent('cancelUpload'));
		expect(status.onCancel).toHaveBeenCalled();
	});

	it('gives screen readers retry and remove actions after a failed upload', () => {
		const status = statusWith({ error: true });
		const accessibility = renderAccessibility(status);

		expect(accessibility?.label).toBe('Error_uploading');
		expect(accessibility?.actions).toEqual([
			{ name: 'retryUpload', label: 'Try_again' },
			{ name: 'cancelUpload', label: 'Remove' }
		]);
		accessibility?.onAction(actionEvent('retryUpload'));
		expect(status.onRetry).toHaveBeenCalled();
	});
});
