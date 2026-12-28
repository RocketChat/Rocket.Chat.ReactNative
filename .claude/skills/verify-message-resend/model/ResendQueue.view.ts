type Vars = { online: boolean; run: string; status: Record<string, string>; flag: Record<string, boolean> };

export const title = 'The queue that sends waiting messages again after a reconnection';

const runs: Record<string, string> = {
	off: 'Queue stopped',
	waiting: 'Queue waiting for older sends',
	passing: 'Queue going through the messages',
	sending: 'Queue sending a message',
	paused: 'Queue paused by a rate limit'
};

const statuses: Record<string, string> = { none: 'not written', temp: 'sending', error: 'error', sent: 'sent' };

const label = (vars: Vars, message: string) =>
	`${statuses[vars.status[message]]}${vars.flag[message] && vars.status[message] === 'error' ? ', waiting' : ''}`;

export const state = (vars: Vars) => ({
	Connection: vars.online ? 'Online' : 'Offline',
	Queue: runs[vars.run],
	Messages: `First ${label(vars, '1')}, second ${label(vars, '2')}`
});

const labels: Record<string, string> = {
	TypeMessage: 'you send a message',
	TapResend: 'you tap Resend',
	EncryptionEnds: 'the message is encrypted, or there is no key',
	Deliver: 'the app posts the message',
	ServerStores: 'the server stores the message',
	AnswerArrives: 'the server says it was sent',
	ServerRefuses: 'the server refuses the message',
	ServerRateLimits: 'the server asks to wait',
	RequestUnanswered: 'the request gets no answer',
	LimitPasses: '60 seconds pass',
	LoseConnection: 'the connection drops',
	LoginSuccess: 'the app reconnects and signs in',
	KeysReady: 'the encryption keys become ready',
	WaitEnds: 'the queue stops waiting for older sends',
	NextMessage: 'the queue takes the next message',
	PassEnds: 'the queue has no more messages'
};

export const step = (action: string) => labels[action.split('(')[0]] ?? null;
