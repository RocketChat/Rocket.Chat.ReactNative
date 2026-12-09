type TMockRow = { id: string; [column: string]: unknown };
type TMockClause = {
	type: string;
	left?: string;
	comparison?: { operator: string; right: { value: unknown } };
	sortColumn?: string;
	sortOrder?: string;
	count?: number;
};

const mockTables: Record<string, TMockRow[]> = {};
jest.mock('../database', () => {
	const matchesClause = (row: TMockRow, clause: TMockClause) => {
		if (clause.type === 'take' || (clause.type === 'sortBy' && clause.sortOrder === 'asc')) {
			return true;
		}
		if (clause.type !== 'where' || !clause.left || !clause.comparison) {
			throw new Error(`unsupported clause ${clause.type}`);
		}
		const cell = row[clause.left] ?? null;
		const { operator, right } = clause.comparison;
		if (operator === 'eq') {
			return cell === right.value;
		}
		if (operator === 'gt') {
			return (cell as number) > (right.value as number);
		}
		throw new Error(`unsupported operator ${operator}`);
	};
	const runQuery = (rows: TMockRow[], clauses: TMockClause[]) => {
		const sortColumn = clauses.find(clause => clause.type === 'sortBy')?.sortColumn;
		const limit = clauses.find(clause => clause.type === 'take')?.count;
		const matching = rows.filter(row => clauses.every(clause => matchesClause(row, clause)));
		const sorted = sortColumn ? matching.sort((a, b) => (a[sortColumn] as number) - (b[sortColumn] as number)) : matching;
		return limit === undefined ? sorted : sorted.slice(0, limit);
	};
	return {
		__esModule: true,
		default: {
			active: {
				get: (table: string) => ({
					find: (id: string) => {
						const row = (mockTables[table] ?? []).find(candidate => candidate.id === id);
						return row ? Promise.resolve(row) : Promise.reject(new Error('Record not found'));
					},
					query: (...clauses: TMockClause[]) => ({
						fetch: () => Promise.resolve(runQuery(mockTables[table] ?? [], clauses))
					})
				})
			}
		}
	};
});

import type AudioManagerInstance from './AudioManager';
import type { AudioStatus } from 'expo-audio';
import type { TMessageModel } from '~/definitions/IMessage';

interface IAudioManagerSetup {
	AudioManager: typeof AudioManagerInstance;
	players: any[];
}

const setup = (): IAudioManagerSetup => {
	jest.resetModules();
	const players: any[] = [];
	const createAudioPlayer = require('expo-audio').createAudioPlayer as jest.Mock;
	createAudioPlayer.mockImplementation(() => {
		const player = {
			play: jest.fn(),
			pause: jest.fn(),
			stop: jest.fn(),
			replay: jest.fn(),
			setPlaying: jest.fn(),
			setLooping: jest.fn(),
			setMuted: jest.fn(),
			setVolume: jest.fn(),
			shouldCorrectPitch: false,
			setPlaybackRate: jest.fn(function (this: { shouldCorrectPitch: boolean }) {
				return this.shouldCorrectPitch;
			}),
			seekTo: jest.fn(),
			release: jest.fn(),
			remove: jest.fn(),
			addListener: jest.fn(() => ({ remove: jest.fn() })),
			removeListener: jest.fn(),
			getStatusAsync: jest.fn(() => Promise.resolve()),
			playing: false,
			looping: false,
			muted: false,
			volume: 1,
			playbackRate: 1,
			currentTime: 0,
			duration: 0,
			loaded: false,
			progress: 0,
			buffering: false,
			keepAlive: false
		};
		players.push(player);
		return player;
	});
	const AudioManager = require('./AudioManager').default;
	return { AudioManager, players };
};

describe('AudioManager', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('loadAudio caches the player keyed by msgId/rid/uri', async () => {
		const { AudioManager, players } = setup();
		const key1 = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://a.mp3' });
		const key2 = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://a.mp3' });

		expect(key1).toBe(key2);
		expect(players).toHaveLength(1);
	});

	it('loadAudio returns different keys for different uris', async () => {
		const { AudioManager, players } = setup();
		const key1 = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://a.mp3' });
		const key2 = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://b.mp3' });

		expect(key1).not.toBe(key2);
		expect(players).toHaveLength(2);
	});

	it('unloadRoomAudios releases only players for the given rid', async () => {
		const { AudioManager, players } = setup();
		await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://a.mp3' });
		await AudioManager.loadAudio({ rid: 'room-2', uri: 'file://b.mp3' });
		const [player1, player2] = players;

		AudioManager.retainRoomAudios('room-1')();

		expect(player1.release).toHaveBeenCalled();
		expect(player2.release).not.toHaveBeenCalled();
	});

	it('unloadRoomAudios matches by exact rid segment, not substring', async () => {
		const { AudioManager, players } = setup();
		await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://room-10/x.mp3' });
		await AudioManager.loadAudio({ rid: 'room-10', uri: 'file://x.mp3' });
		const [playerSubstring, playerExact] = players;

		AudioManager.retainRoomAudios('room-1')();

		expect(playerSubstring.release).toHaveBeenCalled();
		expect(playerExact.release).not.toHaveBeenCalled();
	});

	it("keeps a room's players until the last of its screens closes", async () => {
		const { AudioManager, players } = setup();
		const releaseRoomScreen = AudioManager.retainRoomAudios('room-1');
		const releaseThreadScreen = AudioManager.retainRoomAudios('room-1');
		const releaseSameThreadScreen = AudioManager.retainRoomAudios('room-1');
		const key = AudioManager.loadAudio({ msgId: 'm1', rid: 'room-1', audioUrl: '/a', uri: 'file://a.mp3' });
		const [player] = players;

		releaseSameThreadScreen();
		releaseThreadScreen();
		await AudioManager.playAudio(key);

		expect(player.release).not.toHaveBeenCalled();
		expect(player.play).toHaveBeenCalled();

		releaseRoomScreen();

		expect(player.release).toHaveBeenCalled();
	});

	it('loadAudio keeps one key for a voice message and replaces its player when its file changes', () => {
		const { AudioManager, players } = setup();
		const firstKey = AudioManager.loadAudio({ msgId: 'm1', rid: 'room-1', audioUrl: '/a', uri: 'https://server/a.m4a' });
		const secondKey = AudioManager.loadAudio({ msgId: 'm1', rid: 'room-1', audioUrl: '/a', uri: 'file://a.m4a' });

		expect(secondKey).toBe(firstKey);
		expect(players).toHaveLength(2);
		expect(players[0].release).toHaveBeenCalled();
		expect(AudioManager['audioQueue'][firstKey]).toBe(players[1]);
	});

	it('onEnd releases the player when didJustFinish is true', async () => {
		const { AudioManager, players } = setup();
		const key = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://a.mp3' });
		AudioManager.addAudioRendered(key);

		await AudioManager.onEnd(key, { isLoaded: true, didJustFinish: true, currentTime: 5, duration: 5 } as AudioStatus);

		expect(players[0].release).toHaveBeenCalled();
	});

	it('setPositionAsync seeks the player', async () => {
		const { AudioManager, players } = setup();
		const key = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://a.mp3' });

		await AudioManager.setPositionAsync(key, 10);

		expect(players[0].seekTo).toHaveBeenCalledWith(10);
	});

	// On iOS setPlaybackRate maps to AVPlayer.rate, and a non-zero rate starts playback
	it('setRate does not touch an idle player, so loading never starts playback', async () => {
		const { AudioManager, players } = setup();
		const key = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://a.mp3' });

		AudioManager.setRate(key, 1);

		expect(players[0].setPlaybackRate).not.toHaveBeenCalled();
		expect(players[0].play).not.toHaveBeenCalled();
	});

	it('playAudio applies the rate stored while the player was idle', async () => {
		const { AudioManager, players } = setup();
		const key = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://a.mp3' });
		AudioManager.setRate(key, 1.5);

		await AudioManager.playAudio(key);

		expect(players[0].setPlaybackRate).toHaveBeenCalledWith(1.5, 'medium');
		expect(players[0].setPlaybackRate).toHaveLastReturnedWith(true);
		expect(players[0].play).toHaveBeenCalled();
	});

	it('setRate applies immediately to the audio currently playing', async () => {
		const { AudioManager, players } = setup();
		const key = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://a.mp3' });
		await AudioManager.playAudio(key);
		players[0].setPlaybackRate.mockClear();

		AudioManager.setRate(key, 2);

		expect(players[0].setPlaybackRate).toHaveBeenCalledWith(2, 'medium');
		expect(players[0].setPlaybackRate).toHaveLastReturnedWith(true);
	});

	it('setRate leaves other loaded audios untouched while one is playing', async () => {
		const { AudioManager, players } = setup();
		const playingKey = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://a.mp3' });
		const idleKey = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://b.mp3' });
		await AudioManager.playAudio(playingKey);

		AudioManager.setRate(idleKey, 2);

		expect(players[1].setPlaybackRate).not.toHaveBeenCalled();
		expect(players[1].play).not.toHaveBeenCalled();
	});

	it('a recreated player seeks to the saved position before the rate is applied', async () => {
		const { AudioManager, players } = setup();
		const key = await AudioManager.loadAudio({ rid: 'room-1', uri: 'file://a.mp3' });
		AudioManager.setRate(key, 1.5);
		await AudioManager.setPositionAsync(key, 7);
		await AudioManager.onEnd(key, { isLoaded: true, didJustFinish: true, currentTime: 5, duration: 5 } as AudioStatus);

		await AudioManager.playAudio(key);

		const recreated = players[1];
		const [seekOrder] = recreated.seekTo.mock.invocationCallOrder;
		const [rateOrder] = recreated.setPlaybackRate.mock.invocationCallOrder;
		const [playOrder] = recreated.play.mock.invocationCallOrder;
		expect(recreated.setPlaybackRate).toHaveBeenCalledWith(1.5, 'medium');
		expect(recreated.setPlaybackRate).toHaveLastReturnedWith(true);
		expect(seekOrder).toBeLessThan(rateOrder);
		expect(rateOrder).toBeLessThan(playOrder);
	});

	it('recreates the next completed audio when replaying a sequence', async () => {
		const { AudioManager, players } = setup();
		const firstKey = AudioManager.loadAudio({ msgId: 'a', rid: 'room', audioUrl: '/x', uri: 'file://x' });
		const nextKey = AudioManager.loadAudio({ msgId: 'b', rid: 'room', audioUrl: '/x', uri: 'file://x' });
		const nextMessage = { id: 'b', attachments: [{ audio_url: '/x', audio_type: 'audio/mp3' }] } as TMessageModel;
		jest
			.spyOn(AudioManager, 'getNextAudioMessage')
			.mockImplementation(msgId => Promise.resolve(msgId === 'a' ? nextMessage : null));
		const finished = { isLoaded: true, didJustFinish: true } as AudioStatus;

		await AudioManager.playAudio(firstKey);
		await AudioManager.onEnd(firstKey, finished);
		expect(players[1].play).toHaveBeenCalledTimes(1);
		await AudioManager.onEnd(nextKey, finished);

		await AudioManager.playAudio(firstKey);
		await AudioManager.onEnd(firstKey, finished);

		expect(players).toHaveLength(4);
		expect(players[3].play).toHaveBeenCalledTimes(1);

		await AudioManager.onEnd(nextKey, finished);
		AudioManager.removeAudioRendered(nextKey);
		await AudioManager.playAudio(firstKey);
		await AudioManager.onEnd(firstKey, finished);
		expect(players).toHaveLength(5);
	});

	it('setOnPlaybackStatusUpdate hands a new listener the loaded player status', () => {
		const { AudioManager, players } = setup();
		const audioKey = AudioManager.loadAudio({ msgId: 'a', rid: 'room', uri: 'file://x' });
		const pausedAtThirtySeconds = { isLoaded: true, playing: false, currentTime: 30, duration: 60 } as AudioStatus;
		players[0].currentStatus = pausedAtThirtySeconds;
		const callback = jest.fn();

		AudioManager.setOnPlaybackStatusUpdate(audioKey, callback);

		expect(callback).toHaveBeenCalledWith(pausedAtThirtySeconds);
	});

	it('setOnPlaybackStatusUpdate waits for a player still loading', () => {
		const { AudioManager, players } = setup();
		const audioKey = AudioManager.loadAudio({ msgId: 'a', rid: 'room', uri: 'file://x' });
		players[0].currentStatus = { isLoaded: false } as AudioStatus;
		const callback = jest.fn();

		AudioManager.setOnPlaybackStatusUpdate(audioKey, callback);

		expect(callback).not.toHaveBeenCalled();
	});

	it('room cleanup removes completed audio state and releases live players only in that room', async () => {
		const { AudioManager, players } = setup();
		const completedKey = AudioManager.loadAudio({ msgId: 'a', rid: 'room', uri: 'file://x' });
		const liveKey = AudioManager.loadAudio({ msgId: 'b', rid: 'room', uri: 'file://x' });
		const otherKey = AudioManager.loadAudio({ msgId: 'c', rid: 'other', uri: 'file://x' });
		const callback = jest.fn();
		AudioManager.setOnPlaybackStatusUpdate(completedKey, callback);
		AudioManager.setRate(completedKey, 2);
		await AudioManager.onEnd(completedKey, { isLoaded: true, didJustFinish: true } as AudioStatus);

		AudioManager.retainRoomAudios('room')();

		expect(players[0].release).toHaveBeenCalledTimes(1);
		expect(players[1].release).toHaveBeenCalledTimes(1);
		expect(players[2].release).not.toHaveBeenCalled();
		for (const field of [
			'audioQueue',
			'audioUris',
			'audioPositions',
			'audioRates',
			'audioSubscriptions',
			'audioCallbacks',
			'audioMeta'
		] as const) {
			expect(AudioManager[field]).not.toHaveProperty([completedKey]);
			expect(AudioManager[field]).not.toHaveProperty([liveKey]);
		}
		expect(AudioManager['audioUris'][otherKey]).toBe('file://x');
		expect(AudioManager['audioMeta'][otherKey]).toEqual({ msgId: 'c', rid: 'other' });
		const playAudio = jest.spyOn(AudioManager, 'playAudio');
		await AudioManager.playNextAudioInSequence(liveKey);
		expect(playAudio).not.toHaveBeenCalled();
	});

	describe('next audio in sequence', () => {
		const audio = [{ audio_url: '/x', audio_type: 'audio/mp3' }];
		const finished = { isLoaded: true, didJustFinish: true } as AudioStatus;

		beforeEach(() => {
			mockTables.messages = [
				{ id: 'parent', rid: 'room', ts: 1000, attachments: audio },
				{ id: 'reply-1', rid: 'room', tmid: 'parent', ts: 2000, attachments: audio },
				{ id: 'reply-2', rid: 'room', tmid: 'parent', ts: 2500, attachments: audio },
				{ id: 'room-next', rid: 'room', ts: 3000, attachments: audio }
			];
			mockTables.thread_messages = [
				{ id: 'reply-1', rid: 'parent', ts: 2000, attachments: audio },
				{ id: 'reply-2', rid: 'parent', ts: 2500, attachments: audio }
			];
		});

		const playToEnd = async (AudioManager: typeof AudioManagerInstance, audioKey: string, tmid?: string) => {
			await AudioManager.playAudio(audioKey, { tmid });
			const playAudio = jest.spyOn(AudioManager, 'playAudio');
			await AudioManager.onEnd(audioKey, finished);
			return playAudio;
		};

		it('in a thread, a finished reply plays the next reply', async () => {
			const { AudioManager } = setup();
			const firstReply = AudioManager.loadAudio({
				msgId: 'reply-1',
				rid: 'room',
				audioUrl: '/x',
				uri: 'file://x'
			});
			const secondReply = AudioManager.loadAudio({
				msgId: 'reply-2',
				rid: 'room',
				audioUrl: '/x',
				uri: 'file://x'
			});

			const playAudio = await playToEnd(AudioManager, firstReply, 'parent');

			expect(playAudio).toHaveBeenCalledWith(secondReply, { tmid: 'parent' });
		});

		it('in a thread, the finished thread parent plays the first reply even when only the threads table has it', async () => {
			const { AudioManager } = setup();
			mockTables.messages = mockTables.messages.filter(message => message.id !== 'parent');
			const parent = AudioManager.loadAudio({ msgId: 'parent', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			const firstReply = AudioManager.loadAudio({
				msgId: 'reply-1',
				rid: 'room',
				audioUrl: '/x',
				uri: 'https://server/reply-1.m4a'
			});

			const playAudio = await playToEnd(AudioManager, parent, 'parent');

			expect(playAudio).toHaveBeenCalledWith(firstReply, { tmid: 'parent' });
		});

		it('in the room, a finished message plays the next room message, skipping thread replies', async () => {
			const { AudioManager } = setup();
			const parent = AudioManager.loadAudio({ msgId: 'parent', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			AudioManager.loadAudio({ msgId: 'reply-1', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			const roomNext = AudioManager.loadAudio({ msgId: 'room-next', rid: 'room', audioUrl: '/x', uri: 'file://x' });

			const playAudio = await playToEnd(AudioManager, parent);

			expect(playAudio).toHaveBeenCalledWith(roomNext, { tmid: undefined });
		});

		it('in the room, a finished message does not play a voice message quoted by the next message', async () => {
			const { AudioManager } = setup();
			mockTables.messages = mockTables.messages.map(message =>
				message.id === 'room-next' ? { ...message, attachments: [{ message_link: '/quoted', attachments: audio }] } : message
			);
			const parent = AudioManager.loadAudio({ msgId: 'parent', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			AudioManager.loadAudio({ msgId: 'room-next', rid: 'room', audioUrl: '/quoted', uri: 'file://quoted' });

			const playAudio = await playToEnd(AudioManager, parent);

			expect(playAudio).not.toHaveBeenCalled();
		});

		it("in the room, a finished message plays the next message's own voice, not the voice it quotes", async () => {
			const { AudioManager } = setup();
			mockTables.messages = mockTables.messages.map(message =>
				message.id === 'room-next'
					? { ...message, attachments: [{ message_link: '/quoted', attachments: [{ audio_url: '/quoted' }] }, ...audio] }
					: message
			);
			const parent = AudioManager.loadAudio({ msgId: 'parent', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			AudioManager.loadAudio({ msgId: 'room-next', rid: 'room', audioUrl: '/quoted', uri: 'file://quoted' });
			const ownVoice = AudioManager.loadAudio({ msgId: 'room-next', rid: 'room', audioUrl: '/x', uri: 'file://own' });

			const playAudio = await playToEnd(AudioManager, parent);

			expect(playAudio).toHaveBeenCalledWith(ownVoice, { tmid: undefined });
		});

		it('in the room, a finished message plays nothing when only the voice quoted by the next message is loaded', async () => {
			const { AudioManager } = setup();
			mockTables.messages = mockTables.messages.map(message =>
				message.id === 'room-next'
					? { ...message, attachments: [{ message_link: '/quoted', attachments: [{ audio_url: '/quoted' }] }, ...audio] }
					: message
			);
			const parent = AudioManager.loadAudio({ msgId: 'parent', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			AudioManager.loadAudio({ msgId: 'room-next', rid: 'room', audioUrl: '/quoted', uri: 'file://quoted' });

			const playAudio = await playToEnd(AudioManager, parent);

			expect(playAudio).not.toHaveBeenCalled();
		});

		it("in the room, a finished message plays the next message's first voice attachment, whichever loaded first", async () => {
			const { AudioManager } = setup();
			mockTables.messages = mockTables.messages.map(message =>
				message.id === 'room-next' ? { ...message, attachments: [...audio, { audio_url: '/second' }] } : message
			);
			const parent = AudioManager.loadAudio({ msgId: 'parent', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			AudioManager.loadAudio({ msgId: 'room-next', rid: 'room', audioUrl: '/second', uri: 'file://second' });
			const firstAttachment = AudioManager.loadAudio({ msgId: 'room-next', rid: 'room', audioUrl: '/x', uri: 'file://first' });

			const playAudio = await playToEnd(AudioManager, parent);

			expect(playAudio).toHaveBeenCalledWith(firstAttachment, { tmid: undefined });
		});

		it('in the room, a finished message plays nothing when the next voice message is not downloaded', async () => {
			const { AudioManager } = setup();
			const parent = AudioManager.loadAudio({ msgId: 'parent', rid: 'room', audioUrl: '/x', uri: 'file://x' });

			const playAudio = await playToEnd(AudioManager, parent);

			expect(playAudio).not.toHaveBeenCalled();
		});

		it("in the room, a finished message plays the next message's downloaded voice when its first voice is not downloaded", async () => {
			const { AudioManager } = setup();
			mockTables.messages = mockTables.messages.map(message =>
				message.id === 'room-next' ? { ...message, attachments: [...audio, { audio_url: '/second' }] } : message
			);
			const parent = AudioManager.loadAudio({ msgId: 'parent', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			const secondAttachment = AudioManager.loadAudio({
				msgId: 'room-next',
				rid: 'room',
				audioUrl: '/second',
				uri: 'file://second'
			});

			const playAudio = await playToEnd(AudioManager, parent);

			expect(playAudio).toHaveBeenCalledWith(secondAttachment, { tmid: undefined });
		});

		it('in the room, a finished thread reply plays nothing', async () => {
			const { AudioManager } = setup();
			const reply = AudioManager.loadAudio({ msgId: 'reply-1', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			AudioManager.loadAudio({ msgId: 'reply-2', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			AudioManager.loadAudio({ msgId: 'room-next', rid: 'room', audioUrl: '/x', uri: 'file://x' });

			const playAudio = await playToEnd(AudioManager, reply);

			expect(playAudio).not.toHaveBeenCalled();
		});

		it('a message shown in the room and its thread follows the sequence of the screen it was played from', async () => {
			const { AudioManager } = setup();
			const parent = AudioManager.loadAudio({ msgId: 'parent', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			const firstReply = AudioManager.loadAudio({ msgId: 'reply-1', rid: 'room', audioUrl: '/x', uri: 'file://x' });
			const roomNext = AudioManager.loadAudio({ msgId: 'room-next', rid: 'room', audioUrl: '/x', uri: 'file://x' });

			const playedFromThread = await playToEnd(AudioManager, parent, 'parent');
			expect(playedFromThread).toHaveBeenCalledWith(firstReply, { tmid: 'parent' });
			playedFromThread.mockRestore();

			const playedFromRoom = await playToEnd(AudioManager, parent);
			expect(playedFromRoom).toHaveBeenCalledWith(roomNext, { tmid: undefined });
		});
	});
});
