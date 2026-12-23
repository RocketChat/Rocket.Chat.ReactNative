import { Model } from '@nozbe/watermelondb';
import { json } from '@nozbe/watermelondb/decorators';

import type { IAudioWaveform } from '~/definitions/IAudioWaveform';

export const AUDIO_WAVEFORMS_TABLE = 'audio_waveforms';

const sanitizePeaks = (peaks: unknown): number[] => (Array.isArray(peaks) ? (peaks as number[]) : []);

export default class AudioWaveform extends Model {
	static table = AUDIO_WAVEFORMS_TABLE;

	@json('peaks', sanitizePeaks) declare peaks: IAudioWaveform['peaks'];
}
