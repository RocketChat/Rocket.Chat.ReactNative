type Vars = { session: string; ready: boolean; room: string; thread: string; flag: boolean; send: { step: string } };

export const title = 'The Room copy and the Thread copy of a reply';

const sessions: Record<string, string> = {
	author: 'Author signed in',
	loggedOut: 'Logged out',
	closed: 'Logged out, connection closed',
	wiped: 'Logged out, database reset',
	next: 'Next user signed in'
};

const copies: Record<string, string> = { absent: 'missing', temp: 'sending', error: 'error', sent: 'sent' };

const sends: Record<string, string> = {
	none: 'No send under way',
	typing: 'Encrypting the new reply',
	encrypting: 'Encrypting the reply again',
	marked: 'Ready to post',
	requested: 'Posted, no answer yet',
	stored: 'Stored by the server, no answer yet',
	asking: 'Asking the server for the reply'
};

export const state = (vars: Vars) => ({
	Session: vars.session === 'author' && !vars.ready ? 'Author offline' : sessions[vars.session],
	Send: sends[vars.send.step],
	Copies: `Room copy ${copies[vars.room]}, Thread copy ${copies[vars.thread]}${vars.flag ? ', waiting' : ''}`
});

const labels: Record<string, string> = {
	TypeReply: 'you send a reply',
	ReplyStored: 'the app stores both copies',
	QueueStartsSend: 'the queue takes the reply',
	TapResend: 'you tap Resend',
	EncryptionEnds: 'the reply is encrypted, or there is no key',
	Deliver: 'the app checks the session and posts',
	ServerStores: 'the server stores the reply',
	AnswerArrives: 'the server says it was sent',
	ServerRefuses: 'the server answers 400',
	ConfirmationArrives: 'the server answers whether it has the reply',
	RequestFails: 'the request fails',
	RequestGivenUp: 'the app gives up after 60 seconds',
	LateAnswerArrives: 'the server says it was sent, after the app gave up',
	SyncMarksSent: 'a missed messages sync marks the reply as sent',
	TapDelete: 'you tap Delete',
	RoomCopyRemoved: 'another write removes the Room copy',
	LoseConnection: 'the connection drops',
	Reconnect: 'the app reconnects and signs in',
	KeyArrives: 'the Room key arrives',
	RoomStopsBeingEncrypted: 'the Room stops being encrypted or is removed',
	LogOut: 'you log out',
	ConnectionCloses: 'the logout closes the connection',
	DatabaseReset: 'the logout resets the database',
	NextUserSignsIn: 'another user signs in'
};

export const step = (action: string) => labels[action.split('(')[0]] ?? null;
