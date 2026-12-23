import { type IUserChannel } from '~/definitions/IMessage';

export type TMentionedChannel = Pick<IUserChannel, 'name' | 'fname'>;

const GENERATED_ROOM_NAME = '(?=[a-z]{0,16}[2-9A-Z])[23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz]{17}';
const DISCUSSION_ROOM_NAME = new RegExp(`^${GENERATED_ROOM_NAME}$`);
const ACCENTED_LETTER = '\\p{L}\\p{M}*(?!\\uFE0F)\\p{M}';
const DISCUSSION_MENTION = new RegExp(
	`#(?<=(?:^|@all|@here|[^\\p{L}\\p{N}/.&=?#-])#)(?<!${ACCENTED_LETTER}#)(${GENERATED_ROOM_NAME})(?![\\p{L}\\p{N}_.-])`,
	'gu'
);

export const isDiscussionRoomName = (name: string): boolean => DISCUSSION_ROOM_NAME.test(name);

export const getChannelMentionLabel = ({ name, fname }: TMentionedChannel): string =>
	(isDiscussionRoomName(name) && fname?.trim()) || name;

export const splitDiscussionMentions = (text: string): string[] => text.split(DISCUSSION_MENTION);

export const getMentionedDiscussionNames = (text: string): string[] => [
	...new Set(Array.from(text.matchAll(DISCUSSION_MENTION), ([, name]) => name))
];

export const replaceDiscussionMentions = (text: string, channels?: TMentionedChannel[]): string => {
	if (!channels?.length) {
		return text;
	}
	return text.replace(DISCUSSION_MENTION, (mention: string, name: string) => {
		const channel = channels.find(candidate => candidate.name === name);
		return channel ? `#${getChannelMentionLabel(channel)}` : mention;
	});
};
