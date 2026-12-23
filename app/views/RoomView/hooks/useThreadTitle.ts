import { useDiscussionChannels } from '~/lib/hooks/useDiscussionChannels';
import { replaceDiscussionMentions } from '~/lib/methods/helpers/discussionMentions';

export const useThreadTitle = (tmid?: string, threadName?: string): string | undefined => {
	const mentionText = tmid ? threadName : undefined;
	const channels = useDiscussionChannels({ text: mentionText, messageId: tmid });
	return mentionText ? replaceDiscussionMentions(mentionText, channels) : threadName;
};
