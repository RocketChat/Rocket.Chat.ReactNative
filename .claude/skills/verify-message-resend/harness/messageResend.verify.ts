import { createWorld, NEXT_USER, PARENT, ROOM, settle, type World } from './world';

let world: World;

beforeEach(async () => {
	jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
	world = createWorld();
	await world.login();
	await world.createRow('messages', { id: PARENT, msg: PARENT, status: 0 });
});

afterEach(async () => {
	await world.stop();
	jest.restoreAllMocks();
	jest.useRealTimers();
});

const typeAndFail = async (text: string, tmid?: string) => {
	await world.type(text, tmid);
	await world.requestFails(text);
	return (await world.message(text)).id;
};

const failOffline = async (...texts: string[]) => {
	await world.loseConnection();
	for (const text of texts) {
		await typeAndFail(text);
	}
	world.clearPosts();
};

const failReplyOffline = async () => {
	await world.loseConnection();
	const id = await typeAndFail('reply', PARENT);
	world.clearPosts();
	return id;
};

const leaveWorkspace = async () => {
	await world.logout();
	world.closeHost();
	await world.wipeDatabase();
};

const typeWithoutKey = async (text: string) => {
	await world.createRow('subscriptions', { id: ROOM, encrypted: true });
	world.room.encrypted = true;
	world.room.hasKey = false;
	await world.type(text);
	return (await world.message(text)).id;
};

describe('replays', () => {
	it('order-keys-restart: QueueSendsOneAtATime: the keys become ready while the first message is being sent', async () => {
		await failOffline('first', 'second');
		await world.login();
		await world.keysReady();
		await settle(10_000);
		expect(world.postedTexts()).toEqual(['first']);
	});

	it('order-long-send: OlderSendEndsFirst: a send from before the reconnection takes more than five seconds', async () => {
		await world.loseConnection();
		await world.type('first');
		await typeAndFail('second');
		world.clearPosts();
		await world.login();
		await settle(10_000);
		expect(world.postedTexts()).toEqual([]);
	});

	it('dead-connection: WaitingMessageKeepsItsPlace: the connection drops while the queue encrypts the message', async () => {
		await failOffline('hello');
		world.holdEncryption();
		await world.login();
		await world.loseConnection();
		await world.finishEncryption();
		const postedOffline = world.postedTexts();
		if (postedOffline.length) {
			await world.requestFails();
		}
		const { flag } = await world.copies((await world.message('hello')).id);
		expect({ postedOffline, flag }).toEqual({ postedOffline: [], flag: true });
	});

	it('rate-limit-resend: WaitingMessageKeepsItsPlace: Resend is tapped during the rate limit wait and is limited too', async () => {
		await failOffline('hello');
		await world.login();
		await world.serverRateLimits();
		const { id } = await world.message('hello');
		await world.tapResend(id);
		await world.serverRateLimits();
		expect(await world.copies(id)).toEqual({ room: 'error', thread: 'absent', flag: true });
	});

	it.each([
		['room-decrypted', 'stops being encrypted'],
		['room-removed', 'is removed']
	])('%s: HeldMessageNeverPlain: the Room %s while the message waits for the key', async slug => {
		await world.loseConnection();
		await typeWithoutKey('secret');
		if (slug === 'room-removed') {
			const room = await world.findRow('subscriptions', ROOM);
			await world.db.write(() => room.destroyPermanently());
		} else {
			await world.updateRow('subscriptions', ROOM, room => {
				room.encrypted = false;
			});
		}
		world.room.encrypted = false;
		await world.login();
		expect(world.postedTexts()).toEqual([]);
	});

	it('logout-queue: QueuePostsOnlyAsAuthor: the user logs out while the queue encrypts the message', async () => {
		await failOffline('hello');
		world.holdEncryption();
		await world.login();
		await world.logout();
		await world.finishEncryption();
		expect(world.postedTexts()).toEqual([]);
	});

	it('logout-next-user: SendPostsOnlyAsAuthor: the next user is signed in when the encryption ends', async () => {
		world.holdEncryption();
		await world.type('hello');
		await leaveWorkspace();
		await world.login(NEXT_USER);
		await world.finishEncryption();
		expect(world.posts.map(({ user }) => user)).toEqual([]);
	});

	it('logout-closed-connection: QueuePostsOnlyAsAuthor: the connection is closed when the encryption ends', async () => {
		world.holdEncryption();
		await world.type('hello');
		await leaveWorkspace();
		await world.finishEncryption();
		await world.login(NEXT_USER);
		await settle(1000);
		expect(world.posts.map(({ user }) => user)).toEqual([]);
	});

	it('deleted-room-copy: DeletedMessageNotPosted: the Room copy of a reply disappears while the queue encrypts it', async () => {
		const id = await failReplyOffline();
		world.holdEncryption();
		await world.login();
		const roomCopy = await world.findRow('messages', id);
		await world.db.write(() => roomCopy.destroyPermanently());
		await world.finishEncryption();
		expect(world.postedTexts()).toEqual([]);
	});

	it('delete-during-encryption: DeletedMessageNotPosted: Delete is tapped in the Room while the queue encrypts a reply', async () => {
		const id = await failReplyOffline();
		world.holdEncryption();
		await world.login();
		await world.tapDelete('messages', id);
		await world.finishEncryption();
		const isDeleted = (await world.copies(id)).room === 'absent';
		expect(isDeleted && world.postedTexts().length > 0).toBe(false);
	});

	it('late-answer: SentAnswerIsKept: the server answers after the app gave up waiting', async () => {
		await world.type('slow');
		await settle(61_000);
		const { id } = await world.message('slow');
		expect((await world.copies(id)).room).toBe('error');
		await world.serverAccepts();
		expect((await world.copies(id)).room).toBe('sent');
	});

	it('delete-during-request: NothingDeletedWhileSending: Delete is tapped while the queue posts the message', async () => {
		await failOffline('hello');
		await world.login();
		const { id } = await world.message('hello');
		await world.tapDelete('messages', id);
		expect((await world.copies(id)).room).toBe('temp');
		await world.serverAccepts();
		expect((await world.copies(id)).room).toBe('sent');
	});

	it('resend-offline: WaitingMessageKeepsItsPlace: the login finishes while a Resend tapped offline is prepared', async () => {
		const id = await typeWithoutKey('secret');
		await world.loseConnection();
		world.holdEncryption();
		await world.tapResend(id);
		await world.login();
		await world.finishEncryption();
		expect(await world.copies(id)).toEqual({ room: 'error', thread: 'absent', flag: true });
	});

	it('split-request-fails: ThreadCopyFollowsRoomCopy: a sync marks only the Room copy as sent, then the request fails', async () => {
		const id = await failReplyOffline();
		await world.login();
		await world.updateRow('messages', id, message => {
			message.status = 0;
		});
		await world.requestFails();
		await world.loseConnection();
		await world.login();
		await settle(1000);
		expect((await world.copies(id)).thread).toBe('sent');
	});

	it('split-during-encryption: ThreadCopyFollowsRoomCopy: a sync marks only the Room copy as sent during the encryption', async () => {
		const id = await failReplyOffline();
		world.holdEncryption();
		await world.login();
		await world.updateRow('messages', id, message => {
			message.status = 0;
		});
		await world.finishEncryption();
		await world.loseConnection();
		await world.login();
		await settle(1000);
		expect((await world.copies(id)).thread).toBe('sent');
	});

	it('silent-send: SilentSendIsGivenUp: a send from before the reconnection never gets an answer', async () => {
		await world.loseConnection();
		await world.type('first');
		await typeAndFail('second');
		world.requestStaysSilent();
		world.clearPosts();
		await world.login();
		await settle(61_000);
		expect(world.postedTexts()).toEqual(['first']);
		await world.serverAccepts('first');
		await settle(1000);
		expect(world.postedTexts()).toEqual(['first', 'second']);
	});
});

describe('recorded runs of the queue', () => {
	const texts = ['first', 'second'];

	const observeQueue = async (action?: string, params?: unknown[]) => {
		const rows = await Promise.all(texts.map(text => world.message(text)));
		const copies = await Promise.all(rows.map(row => (row ? world.copies(row.id) : { room: 'none', flag: false })));
		world.observe({ status: copies.map(({ room }) => room), flag: copies.map(({ flag }) => flag) }, action, params);
	};

	const typeAndFailBoth = async () => {
		world.observe({ online: true, locked: [], status: ['none', 'none'] });
		await world.loseConnection();
		world.observe({ online: false }, 'LoseConnection');
		for (const [index, text] of texts.entries()) {
			await world.type(text);
			await observeQueue('TypeMessage', [index + 1]);
			await world.requestFails(text);
			await observeQueue('RequestUnanswered', [index + 1]);
		}
		await world.login();
		world.observe({ online: true }, 'LoginSuccess');
	};

	const accept = async (message: number) => {
		await world.serverAccepts(texts[message - 1]);
		await observeQueue('AnswerArrives', [message]);
	};

	it('queue-sent', async () => {
		world.observe({ online: true, locked: [], status: ['none', 'none'] });
		await world.type('first');
		await observeQueue('TypeMessage', [1]);
		await accept(1);
		world.record('queue-sent');
	});

	it('queue-resent-in-order', async () => {
		await typeAndFailBoth();
		await accept(1);
		await settle(1000);
		await accept(2);
		world.record('queue-resent-in-order');
	});

	it('queue-stops-unanswered', async () => {
		await typeAndFailBoth();
		await world.requestFails('first');
		await observeQueue('RequestUnanswered', [1]);
		await world.login();
		await settle(1000);
		world.record('queue-stops-unanswered');
	});

	it('queue-rate-limited', async () => {
		await typeAndFailBoth();
		await world.serverRateLimits();
		await observeQueue('ServerRateLimits', [1]);
		const { id } = await world.message('first');
		await world.tapResend(id);
		world.observe({}, 'TapResend', [1]);
		await world.serverRateLimits();
		await observeQueue('ServerRateLimits', [1]);
		await settle(31_000);
		await accept(1);
		await settle(1000);
		await accept(2);
		world.record('queue-rate-limited');
	});
});

describe('recorded runs of a thread reply', () => {
	const observeReply = async (action?: string) => {
		const reply = await world.message('reply');
		const { room, thread, flag } = reply ? await world.copies(reply.id) : { room: 'absent', thread: 'absent', flag: false };
		world.observe({ room, thread, flag }, action);
	};

	const start = () => world.observe({ session: 'author', ready: true, encrypted: false, room: 'absent', thread: 'absent' });

	const typeReply = async () => {
		await world.type('reply', PARENT);
		world.observe({}, 'TypeReply');
		await observeReply('ReplyStored');
	};

	const typeAndFailReply = async () => {
		start();
		await world.loseConnection();
		world.observe({ ready: false }, 'LoseConnection');
		await typeReply();
		await world.requestFails();
		await observeReply('RequestFails');
		await world.login();
		world.observe({ ready: true }, 'Reconnect');
	};

	it('reply-sent', async () => {
		start();
		await typeReply();
		await world.serverAccepts();
		await observeReply('AnswerArrives');
		world.record('reply-sent');
	});

	it('reply-resent', async () => {
		await typeAndFailReply();
		await world.serverAccepts();
		await observeReply('AnswerArrives');
		world.record('reply-resent');
	});

	it('reply-late-answer', async () => {
		start();
		await typeReply();
		await settle(61_000);
		await observeReply('RequestGivenUp');
		await world.serverAccepts();
		await observeReply('LateAnswerArrives');
		world.record('reply-late-answer');
	});

	it('reply-split', async () => {
		await typeAndFailReply();
		const { id } = await world.message('reply');
		await world.updateRow('messages', id, message => {
			message.status = 0;
		});
		await observeReply('SyncMarksSent');
		await world.requestFails();
		await observeReply('RequestFails');
		world.record('reply-split');
	});

	it('reply-logout', async () => {
		start();
		world.holdEncryption();
		await world.type('reply', PARENT);
		world.observe({}, 'TypeReply');
		await world.logout();
		world.observe({ session: 'loggedOut', ready: false }, 'LogOut');
		world.closeHost();
		world.observe({ session: 'closed' }, 'ConnectionCloses');
		await world.wipeDatabase();
		await observeReply('DatabaseReset');
		await world.finishEncryption();
		await observeReply('Deliver');
		await world.login(NEXT_USER);
		await settle(1000);
		await observeReply('NextUserSignsIn');
		expect(world.posts).toEqual([]);
		world.record('reply-logout');
	});
});
