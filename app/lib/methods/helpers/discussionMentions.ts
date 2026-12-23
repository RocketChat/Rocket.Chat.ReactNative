import { type IUserChannel } from '~/definitions/IMessage';

export type TMentionedChannel = Pick<IUserChannel, 'name' | 'fname'>;

const DISCUSSION_ROOM_NAME = /^(?=.*[2-9A-Z])[23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz]{17}$/;
const CHANNEL_MENTION = /(^|[\s([*~_|>`\p{So}\p{Sk}\uFE0F]|:[\w+-]+:)#([\p{L}\p{N}_.-]+)/gu;

const isDiscussionRoomName = (name: string): boolean => DISCUSSION_ROOM_NAME.test(name);

export const getChannelMentionLabel = ({ name, fname }: TMentionedChannel): string =>
	(isDiscussionRoomName(name) && fname?.trim()) || name;

export const getMentionedDiscussionNames = (text: string): string[] => {
	const mentionedNames = Array.from(text.matchAll(CHANNEL_MENTION), ([, , name]) => name);
	return [...new Set(mentionedNames.filter(isDiscussionRoomName))];
};

export const replaceDiscussionMentions = (text: string, channels?: TMentionedChannel[]): string => {
	if (!channels?.length) {
		return text;
	}
	return text.replace(CHANNEL_MENTION, (mention: string, precedingCharacter: string, name: string) => {
		const channel = channels.find(candidate => candidate.name === name);
		return channel ? `${precedingCharacter}#${getChannelMentionLabel(channel)}` : mention;
	});
};
