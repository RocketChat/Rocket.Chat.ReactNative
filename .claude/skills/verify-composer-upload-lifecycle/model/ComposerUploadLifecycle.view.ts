type Vars = {
	composerFile: boolean;
	composerText: boolean;
	record: 'none' | 'uploading' | 'failed';
	stage: Record<string, string>;
	delivered: number;
	deliveredText: boolean;
	cancelled: boolean;
};

const settled = ['idle', 'done'];

export const title = 'A file sent from the composer';

export const state = (vars: Vars) => {
	const working = Object.values(vars.stage).filter(stage => !settled.includes(stage)).length;
	return {
		Composer: vars.composerFile ? (vars.composerText ? 'File and text' : 'File only') : vars.composerText ? 'Text only' : 'Empty',
		Upload: {
			none: vars.delivered
				? `Sent ${vars.delivered}x${vars.deliveredText ? '' : ' without text'}`
				: vars.cancelled
					? 'Cancelled'
					: 'Not saved',
			uploading: 'In the banner, uploading',
			failed: 'In the banner, Try again'
		}[vars.record],
		Sends: `${working} in progress`
	};
};

const labels: Record<string, string> = {
	QuotePrepared: 'the quote link is ready and the composer clears the file',
	FindUploadRecord: 'the send looks for a saved upload of this file',
	UnsavedFileReturns: 'the file comes back to the composer',
	UploadStarts: 'the upload to the server starts',
	ServerAccepts: 'the server accepts the file',
	UploadFails: 'the upload fails',
	CancelUpload: 'you tap Cancel in the upload banner',
	StartEdit: 'you start editing a message',
	TapTryAgain: 'you tap Try again'
};

export const step = (action: string, from: Vars, to: Vars) => {
	const name = action.split('(')[0];
	if (name === 'TapSend') {
		return action.includes('tap2') ? 'you tap Send again' : 'you tap Send';
	}
	if (name === 'CreateUploadRecord') {
		return from.record !== to.record ? 'the upload is saved' : 'saving the upload fails';
	}
	return labels[name] ?? null;
};
