import { useEffect, useMemo, useState } from 'react';

import { type IUserChannel } from '~/definitions/IMessage';
import { getDiscussionChannels } from '~/lib/database/services/Discussion';
import { getMentionedDiscussionNames } from '~/lib/methods/helpers/discussionMentions';
import log from '~/lib/methods/helpers/log';

interface IUseDiscussionChannelsParams {
	text?: string | null;
	channels?: IUserChannel[];
	messageId?: string;
}

const NAME_SEPARATOR = ' ';

const getUnnamedDiscussions = (text: string, channels: IUserChannel[] = []): string =>
	getMentionedDiscussionNames(text)
		.filter(name => !channels.some(channel => channel.name === name && channel.fname?.trim()))
		.join(NAME_SEPARATOR);

export const useDiscussionChannels = ({
	text,
	channels,
	messageId
}: IUseDiscussionChannelsParams): IUserChannel[] | undefined => {
	const [localChannels, setLocalChannels] = useState<IUserChannel[]>([]);
	const unnamedDiscussions = getUnnamedDiscussions(String(text ?? ''), channels);

	useEffect(() => {
		if (!unnamedDiscussions) {
			return;
		}
		let cancelled = false;
		const load = async () => {
			try {
				const discussionChannels = await getDiscussionChannels(unnamedDiscussions.split(NAME_SEPARATOR), messageId);
				if (!cancelled) {
					setLocalChannels(discussionChannels);
				}
			} catch (error) {
				log(error);
			}
		};
		load();
		return () => {
			cancelled = true;
		};
	}, [unnamedDiscussions, messageId]);

	return useMemo(() => {
		const fallbackChannels = localChannels.filter(({ name }) => unnamedDiscussions.includes(name));
		return fallbackChannels.length ? [...fallbackChannels, ...(channels ?? [])] : channels;
	}, [localChannels, channels, unnamedDiscussions]);
};
