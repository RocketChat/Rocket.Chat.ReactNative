import type { ICustomEmojiDescriptor } from '~/definitions/ICustomEmojiDescriptor';
import { type PaginatedRequest } from '../helpers/PaginatedRequest';
import { type PaginatedResult } from '../helpers/PaginatedResult';

export type EmojiCustomEndpoints = {
	'emoji-custom': {
		GET: () => {
			emojis: ICustomEmojiDescriptor[];
		};
	};
	'emoji-custom.all': {
		GET: (params: PaginatedRequest<{ query: string }, 'name'>) => {
			emojis: ICustomEmojiDescriptor[];
		} & PaginatedResult;
	};
	'emoji-custom.list': {
		GET: (params: { updatedSince: string }) => {
			emojis: {
				update: ICustomEmojiDescriptor[];
				remove: ICustomEmojiDescriptor[];
			};
		};
	};
	'emoji-custom.delete': {
		POST: (params: { emojiId: ICustomEmojiDescriptor['_id'] }) => void;
	};
};
