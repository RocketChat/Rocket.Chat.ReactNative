type Vars = {
	queue: string;
	rowLive: boolean;
	rowError: boolean;
	posted: string[];
	cancelPc: string;
};

const row = (v: Vars) => {
	if (!v.rowLive) {
		return 'No Temp upload message';
	}
	return v.rowError ? 'Temp upload message with Try again' : 'Temp upload message with progress';
};

const activity = (v: Vars) => {
	if (v.cancelPc === 'destroy') {
		return 'Removing';
	}
	return v.queue === 'none' ? 'No upload running' : 'Uploading';
};

export const title = 'Upload of one file to one Room';

export const state = (v: Vars) => [activity(v), row(v), `${v.posted.length} posted`];

const labels: Record<string, string> = {
	TapRetry: 'you tap Try again',
	SendSameFileAgain: 'you send the same file again',
	TapCancel: 'you tap Cancel or Remove',
	CancelDestroysRecord: 'Remove deletes the Temp upload message',
	OpenRoom: 'you open the Room',
	FetchInactiveUploads: 'the Room reads its uploads',
	RoomSettleWaitEnds: 'the Room stops waiting for the message',
	SettleInactiveRecord: 'the Room settles a stale upload',
	MessageArrives: 'the message arrives',
	ReadPendingRemoval: 'the upload checks for a pending Remove',
	RemovalLands: 'the upload stops waiting for the pending Remove',
	LookUpRecord: 'the upload looks up its Temp upload message',
	ClaimInOtherWorkspace: 'the upload creates its Temp upload message in the workspace you switched to',
	ResetRecord: 'the upload resets its Temp upload message',
	DestroyExistingRecord: 'the upload deletes a Temp upload message whose file is shown',
	InsertRecord: 'the upload adds a Temp upload message',
	ClaimSeesReopenedDatabase: 'the upload sees the workspace database was reopened and starts its claim again',
	PrepareRequest: 'the upload prepares the request',
	UploadSucceeds: 'rooms.media answers',
	UploadFails: 'rooms.media fails or is aborted',
	PlaceCachedCopy: 'the sent file is placed in the media cache',
	SaveUploadedFile: 'the upload saves the file id',
	ConfirmSucceeds: 'rooms.mediaConfirm posts the message',
	ConfirmFails: 'rooms.mediaConfirm fails',
	ConfirmAnswerLost: 'rooms.mediaConfirm posts but its answer is lost',
	RemoveOnMessageArrival: 'the sent upload deletes its Temp upload message',
	CatchUploadError: 'the upload handles the failure',
	SettleWaitEnds: 'the failed upload stops waiting for the message',
	SettleAttemptRecord: 'the failed upload settles its Temp upload message'
};

export const step = (action: string) => {
	const name = action.replace(/\(.*$/, '');
	if (name === 'Done') {
		return null;
	}
	return labels[name] ?? name;
};
