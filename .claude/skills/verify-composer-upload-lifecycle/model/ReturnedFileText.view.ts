type Vars = {
	send: 'idle' | 'pending' | 'returned';
	secondSend: 'idle' | 'pending' | 'returned';
	recording: boolean;
	action: string;
	quotes: string[];
	captions: string[];
};

const files = { idle: 'File not sent yet', pending: 'File being saved', returned: 'File back in the composer' };

const captionLabels: Record<string, string> = { first: 'Caption', second: 'Second caption' };

const activities: Record<string, string> = { edit: 'Editing a message', react: 'Reaction picker open' };

export const title = 'The caption and quote of a file that was never saved';

export const state = (vars: Vars) => ({
	File: vars.secondSend === 'idle' ? files[vars.send] : [files[vars.send], `second: ${files[vars.secondSend]}`].join(', '),
	Composer: [activities[vars.action], vars.recording && 'recording audio'].filter(Boolean).join(' and ') || 'Writing',
	Text: `${
		[...vars.captions]
			.sort()
			.map(caption => captionLabels[caption])
			.join(' and ') || 'No caption'
	}, ${vars.quotes.includes('sent') ? 'quote' : 'no quote'}`
});

const labels: Record<string, string> = {
	TapSend: 'you tap Send',
	TapSendAgain: 'you send a second file with its own caption',
	StartRecording: 'you start recording audio',
	FileReturns: 'saving the upload fails and the file comes back',
	SecondFileReturns: 'saving the second upload fails and the second file comes back',
	EndRecording: 'you delete the recording',
	StartEdit: 'you start editing a message',
	CancelEdit: 'you cancel the edit',
	StartReacting: 'you open the reaction picker',
	CloseReactionPicker: 'you close the reaction picker',
	QuoteAnother: 'you quote another message',
	SaveDraft: 'the draft is saved',
	DraftLoads: 'the saved draft loads'
};

export const step = (action: string) => labels[action] ?? null;
