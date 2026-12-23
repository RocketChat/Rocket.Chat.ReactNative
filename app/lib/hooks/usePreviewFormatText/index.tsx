import removeMarkdown from 'remove-markdown';

import useShortnameToUnicode from '../useShortnameToUnicode';
import { formatText } from '~/lib/helpers/formatText';
import { formatHyperlink } from '~/lib/helpers/formatHyperlink';
import { type IMentionedChannel, replaceDiscussionMentions } from '~/lib/methods/helpers/discussionMentions';

const usePreviewFormatText = (msg: string, channels?: IMentionedChannel[]) => {
	const { formatShortnameToUnicode } = useShortnameToUnicode();

	let m = formatText(msg);
	m = formatHyperlink(m);
	m = formatShortnameToUnicode(m);
	// Removes sequential empty spaces before to use removeMarkdown,
	// because with some edge cases the library takes a long time to finish the process
	m = m.replace(/\s+/g, ' ');
	m = removeMarkdown(m);
	// Removes sequential empty spaces to remove leading empty space on quotes at the rooms list view
	m = m.replace(/\s+/g, ' ');
	m = m.replace(/\n+/g, ' ');
	return replaceDiscussionMentions(m, channels);
};

export default usePreviewFormatText;
