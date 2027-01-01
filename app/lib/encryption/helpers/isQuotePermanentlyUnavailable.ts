interface IFailedRequest {
	status?: number;
	data?: {
		error?: string;
		errorType?: string;
	};
}

export const isQuotePermanentlyUnavailable = ({ status, data }: IFailedRequest = {}): boolean => {
	const isRoomForbidden = status === 403 || (status === 400 && data?.errorType === 'error-not-allowed');
	const isMessageDeleted = status === 400 && data?.error === undefined;
	return isRoomForbidden || isMessageDeleted;
};
