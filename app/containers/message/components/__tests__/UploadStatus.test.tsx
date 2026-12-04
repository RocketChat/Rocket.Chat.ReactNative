import { fireEvent, render, screen } from '@testing-library/react-native';

import UploadStatus, { type IUploadStatus, UploadStatusProvider } from '../UploadStatus';

jest.mock('~/i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));

const renderStatus = (status: Partial<IUploadStatus>) => {
	const value: IUploadStatus = { progress: 0, error: false, onCancel: jest.fn(), onRetry: jest.fn(), ...status };
	render(
		<UploadStatusProvider value={value}>
			<UploadStatus />
		</UploadStatusProvider>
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

		expect(screen.getByTestId('upload-status-progress').props.accessibilityValue).toMatchObject({ now: 40 });
		fireEvent.press(screen.getByTestId('upload-status-cancel'));
		expect(onCancel).toHaveBeenCalled();
	});

	it('offers retry and remove after a failed upload', () => {
		const { onRetry, onCancel } = renderStatus({ error: true });

		expect(screen.queryByTestId('upload-status-progress')).toBeNull();
		expect(screen.getByText('Error_uploading')).toBeTruthy();
		fireEvent.press(screen.getByTestId('upload-status-retry'));
		fireEvent.press(screen.getByTestId('upload-status-remove'));
		expect(onRetry).toHaveBeenCalled();
		expect(onCancel).toHaveBeenCalled();
	});
});
