import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import { Q } from '@nozbe/watermelondb';

import dayjs from '../dayjs';
import { getMessageById } from '../database/services/Message';
import { getThreadMessageById } from '../database/services/ThreadMessage';
import database from '../database';
import log from './helpers/log';
import { AUDIO_MODE } from '../constants/audio';

const getAudioKey = ({ msgId, rid, source }: { msgId?: string; rid: string; source: string }) => `${msgId}-${rid}-${source}`;

const nextByTs = (ts: string | number | Date) => [Q.where('ts', Q.gt(dayjs(ts).valueOf())), Q.sortBy('ts', Q.asc), Q.take(1)];

class AudioManagerClass {
	private audioQueue: { [audioKey: string]: AudioPlayer };
	private audioUris: { [audioKey: string]: string };
	private audioPositions: { [audioKey: string]: number };
	private audioRates: { [audioKey: string]: number };
	private audioSubscriptions: { [audioKey: string]: () => void };
	private audioCallbacks: { [audioKey: string]: (status: AudioStatus) => void };
	private audioMeta: { [audioKey: string]: { msgId?: string; rid: string; playedFromTmid?: string } };
	private audioPlaying: string;
	private audiosRendered: Set<string>;
	private roomScreenCounts: Map<string, number>;

	constructor() {
		this.audioQueue = {};
		this.audioUris = {};
		this.audioPositions = {};
		this.audioRates = {};
		this.audioSubscriptions = {};
		this.audioCallbacks = {};
		this.audioMeta = {};
		this.audioPlaying = '';
		this.audiosRendered = new Set<string>();
		this.roomScreenCounts = new Map<string, number>();
	}

	addAudioRendered = (audioKey: string) => {
		this.audiosRendered.add(audioKey);
	};

	removeAudioRendered = (audioKey: string) => {
		this.audiosRendered.delete(audioKey);
	};

	loadAudio({ msgId, rid, audioUrl, uri }: { rid: string; msgId?: string; audioUrl?: string; uri: string }): string {
		const audioKey = getAudioKey({ msgId, rid, source: audioUrl ?? uri });
		this.addAudioRendered(audioKey);
		this.audioMeta[audioKey] = { ...this.audioMeta[audioKey], msgId, rid };
		if (this.audioQueue[audioKey] && this.audioUris[audioKey] !== uri) {
			this.releasePlayer(audioKey);
		}
		this.audioUris[audioKey] = uri;
		if (this.audioQueue[audioKey]) {
			return audioKey;
		}

		const sound = createAudioPlayer({ uri });
		this.audioQueue[audioKey] = sound;
		return audioKey;
	}

	private releasePlayer(audioKey: string) {
		this.audioSubscriptions[audioKey]?.();
		delete this.audioSubscriptions[audioKey];
		this.audioQueue[audioKey]?.release();
		delete this.audioQueue[audioKey];
		if (this.audioPlaying === audioKey) {
			this.audioPlaying = '';
		}
	}

	async playAudio(audioKey: string, playedFrom?: { tmid?: string }) {
		if (playedFrom && this.audioMeta[audioKey]) {
			this.audioMeta[audioKey].playedFromTmid = playedFrom.tmid;
		}
		if (this.audioPlaying) {
			this.pauseAudio();
		}

		// If player was released, recreate it
		if (!this.audioQueue[audioKey] && this.audioUris[audioKey]) {
			const sound = createAudioPlayer({ uri: this.audioUris[audioKey] });
			this.audioQueue[audioKey] = sound;

			if (this.audioPositions[audioKey] !== undefined) {
				await sound.seekTo(this.audioPositions[audioKey]);
			}

			// Re-register the callback if it exists
			if (this.audioCallbacks[audioKey]) {
				const sub = sound.addListener('playbackStatusUpdate', status => {
					this.onPlaybackStatusUpdate(audioKey, status, this.audioCallbacks[audioKey]);
				});
				if (sub) this.audioSubscriptions[audioKey] = () => sub.remove?.();
			}
		}

		try {
			await setAudioModeAsync(AUDIO_MODE);
			this.audioPlaying = audioKey;
			this.setRate(audioKey, this.audioRates[audioKey]);
			this.audioQueue[audioKey]?.play();
		} catch (error) {
			log(error);
		}
	}

	pauseAudio(): void {
		if (this.audioPlaying) {
			this.audioQueue[this.audioPlaying]?.pause();
			this.audioPlaying = '';
		}
	}

	async setPositionAsync(audioKey: string, time: number) {
		this.audioPositions[audioKey] = time;
		try {
			await this.audioQueue[audioKey]?.seekTo(time);
		} catch (error) {
			log(error);
		}
	}

	setRate(audioKey: string, value = 1.0): void {
		this.audioRates[audioKey] = value;
		if (!audioKey || this.audioPlaying !== audioKey) {
			return;
		}

		try {
			const player = this.audioQueue[audioKey];
			if (!player) return;
			player.shouldCorrectPitch = true;
			player.setPlaybackRate(value, 'medium');
		} catch (error) {
			log(error);
		}
	}

	onPlaybackStatusUpdate(audioKey: string, status: AudioStatus, callback: (status: AudioStatus) => void): void {
		if (status) {
			callback(status);
			this.onEnd(audioKey, status);
		}
	}

	setOnPlaybackStatusUpdate(audioKey: string, callback: (status: AudioStatus) => void): void {
		this.audioCallbacks[audioKey] = callback;
		this.audioSubscriptions[audioKey]?.();
		const sub = this.audioQueue[audioKey]?.addListener('playbackStatusUpdate', status => {
			this.onPlaybackStatusUpdate(audioKey, status, callback);
		});
		if (sub) this.audioSubscriptions[audioKey] = () => sub.remove?.();
		const status = this.audioQueue[audioKey]?.currentStatus;
		if (status?.isLoaded) {
			callback(status);
		}
	}

	async onEnd(audioKey: string, status: AudioStatus): Promise<void> {
		if (!this.audioQueue[audioKey]) {
			return;
		}

		if (status.isLoaded && status.didJustFinish) {
			try {
				this.releasePlayer(audioKey);
				this.audioPositions[audioKey] = 0;
				this.audioPlaying = '';
				await this.playNextAudioInSequence(audioKey);
			} catch (error) {
				log(error);
			}
		}
	}

	private async getNextThreadAudioMessage(msgId: string, tmid: string) {
		const isThreadParent = msgId === tmid;
		const finishedTs = isThreadParent ? 0 : (await getThreadMessageById(msgId))?.ts;
		if (finishedTs === undefined) {
			return null;
		}
		const [message] = await database.active
			.get('thread_messages')
			.query(Q.where('rid', tmid), ...nextByTs(finishedTs))
			.fetch();
		return message ?? null;
	}

	private async getNextRoomAudioMessage(msgId: string, rid: string) {
		const finished = await getMessageById(msgId);
		if (!finished || finished.tmid) {
			return null;
		}
		const [message] = await database.active
			.get('messages')
			.query(Q.where('rid', rid), Q.where('tmid', null), ...nextByTs(finished.ts))
			.fetch();
		return message ?? null;
	}

	getNextAudioMessage(msgId: string, rid: string, tmid?: string) {
		return tmid ? this.getNextThreadAudioMessage(msgId, tmid) : this.getNextRoomAudioMessage(msgId, rid);
	}

	async playNextAudioInSequence(previousAudioKey: string) {
		const meta = this.audioMeta[previousAudioKey];
		if (!meta?.msgId) {
			return;
		}
		const { msgId, rid, playedFromTmid: tmid } = meta;
		const nextMessage = await this.getNextAudioMessage(msgId, rid, tmid);
		if (!nextMessage) {
			return;
		}
		const nextAudioKey = (nextMessage.attachments ?? [])
			.flatMap(attachment =>
				attachment.audio_url ? [getAudioKey({ msgId: nextMessage.id, rid, source: attachment.audio_url })] : []
			)
			.find(audioKey => this.audiosRendered.has(audioKey));
		if (nextAudioKey) {
			await this.playAudio(nextAudioKey, { tmid });
		}
	}

	retainRoomAudios(rid: string): () => void {
		this.roomScreenCounts.set(rid, (this.roomScreenCounts.get(rid) ?? 0) + 1);
		return () => {
			const remainingScreens = (this.roomScreenCounts.get(rid) ?? 1) - 1;
			if (remainingScreens > 0) {
				this.roomScreenCounts.set(rid, remainingScreens);
				return;
			}
			this.roomScreenCounts.delete(rid);
			this.unloadRoomAudios(rid);
		};
	}

	private unloadRoomAudios(rid: string) {
		const roomAudioKeys = Object.keys(this.audioMeta).filter(audioKey => this.audioMeta[audioKey].rid === rid);
		roomAudioKeys.forEach(audioKey => {
			try {
				this.releasePlayer(audioKey);
			} catch (error) {
				log(error);
			}
			delete this.audioCallbacks[audioKey];
			delete this.audioUris[audioKey];
			delete this.audioPositions[audioKey];
			delete this.audioRates[audioKey];
			delete this.audioMeta[audioKey];
			this.audiosRendered.delete(audioKey);
		});
	}
}

const AudioManager = new AudioManagerClass();
export default AudioManager;
