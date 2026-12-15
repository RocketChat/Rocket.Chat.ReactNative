import { type MarkdownStyle, EnrichedMarkdownText } from 'react-native-enriched-markdown';

interface IMarkdownTextProps {
	content: string;
	markdownStyle: MarkdownStyle;
	selectable?: boolean;
	onLinkPress: (url: string) => void;
	onLinkLongPress: (url: string) => void;
}

const MarkdownText = ({ content, markdownStyle, selectable = false, onLinkPress, onLinkLongPress }: IMarkdownTextProps) => (
	<EnrichedMarkdownText
		markdown={content}
		markdownStyle={markdownStyle}
		flavor='github'
		md4cFlags={{ latexMath: true }}
		selectable={selectable}
		enableTaskListItemToggle={false}
		enableBlockContextMenu={false}
		onLinkPress={event => onLinkPress(event.url)}
		onLinkLongPress={event => onLinkLongPress(event.url)}
	/>
);

export default MarkdownText;
