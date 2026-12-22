/* eslint-disable react-hooks/rules-of-hooks */
import { useContext, useRef, type ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
	UiKitParserMessage,
	UiKitParserModal,
	uiKitMessage,
	uiKitModal,
	BlockContext,
	type Markdown as IMarkdown,
	type PlainText
} from '@rocket.chat/ui-kit';

import Markdown, { MarkdownPreview } from '../markdown';
import Button from './Button';
import { FormTextInput } from '../TextInput/FormTextInput';
import { KitContext, textParser, useBlockContext } from './utils';
import { themes } from '~/lib/constants/colors';
import sharedStyles from '~/views/Styles';
import { Divider } from './Divider';
import { Section } from './Section';
import { Actions } from './Actions';
import { Image } from './Image';
import { Select } from './Select';
import { RadioButton } from './RadioButton';
import { Context } from './Context';
import { MultiSelect } from './MultiSelect';
import { Input } from './Input';
import { DatePicker } from './DatePicker';
import { Overflow } from './Overflow';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { InfoCard } from './InfoCard';
import { Preview } from './Preview';
import { ThemeContext } from '~/theme';
import {
	type IActions,
	type IButton,
	type IContext,
	type IElement,
	type IIcon,
	type IIconButton,
	type IInfoCard,
	type IInputIndex,
	type IParser,
	type IPreview,
	type ISection
} from './interfaces';
import VideoConferenceBlock from './VideoConferenceBlock';
import I18n from '~/i18n';

const styles = StyleSheet.create({
	input: {
		marginBottom: 0
	},
	multiline: {
		height: 130
	},
	button: {
		marginBottom: 16
	},
	text: {
		fontSize: 16,
		lineHeight: 22,
		textAlignVertical: 'center',
		...sharedStyles.textRegular
	}
});

const plainText = ({ text } = { text: '' }) => text;

const LAYOUT_BLOCK_TYPES_MISSING_FROM_UI_KIT_MESSAGES = ['info_card', 'markdown'];

class MessageParser extends UiKitParserMessage<ReactElement> {
	constructor() {
		super();
		const allowedLayoutBlockTypes: Set<string> = this.allowedLayoutBlockTypes;
		LAYOUT_BLOCK_TYPES_MISSING_FROM_UI_KIT_MESSAGES.forEach(type => allowedLayoutBlockTypes.add(type));
	}

	get current() {
		return this as unknown as IParser;
	}

	plain_text(element: PlainText, context: BlockContext): ReactElement {
		const { theme } = useContext(ThemeContext);

		const isContext = context === BlockContext.CONTEXT;
		if (isContext) {
			return <MarkdownPreview msg={element.text} numberOfLines={0} />;
		}
		return <Text style={[styles.text, { color: themes[theme].fontDefault }]}>{element.text}</Text>;
	}

	mrkdwn(element: IMarkdown, context: BlockContext): ReactElement {
		const isContext = context === BlockContext.CONTEXT;
		if (isContext) {
			return <MarkdownPreview msg={element.text} numberOfLines={0} />;
		}
		return <Markdown msg={element.i18n ? I18n.t(element.i18n.key) : element.text} />;
	}

	button(element: IButton, context: BlockContext): ReactElement {
		const { text, value, actionId, style } = element;
		const [{ loading }, action] = useBlockContext(element, context);
		return (
			<Button
				key={actionId}
				type={style}
				title={textParser([text])}
				loading={loading}
				onPress={() => action({ value })}
				style={styles.button}
			/>
		);
	}

	icon(element: IIcon, _context: BlockContext): ReactElement {
		return <Icon element={element} />;
	}

	icon_button(element: IIconButton, context: BlockContext): ReactElement {
		return <IconButton element={element} context={context} />;
	}

	divider(): ReactElement {
		return <Divider />;
	}

	section(args: ISection): ReactElement {
		return <Section {...args} parser={this.current} />;
	}

	actions(args: IActions): ReactElement {
		return <Actions {...args} parser={this.current} />;
	}

	overflow(element: IElement, context: BlockContext): ReactElement {
		const [{ loading }, action] = useBlockContext({ ...element, actionId: element.actionId || '' }, context);
		return <Overflow element={element} context={context} loading={loading} action={action} parser={this.current} />;
	}

	datePicker(element: IElement, context: BlockContext): ReactElement {
		const [{ loading, value, error, language }, action] = useBlockContext(
			{ ...element, actionId: element.actionId || '' },
			context
		);
		return (
			<DatePicker
				element={element}
				language={language}
				value={value}
				action={action}
				context={context}
				loading={loading}
				error={error}
			/>
		);
	}

	image(element: IElement, context: BlockContext): ReactElement {
		return <Image element={element} context={context} />;
	}

	context({ elements }: IContext): ReactElement {
		return <Context elements={elements} parser={this.current} />;
	}

	info_card(args: IInfoCard): ReactElement {
		return <InfoCard {...args} parser={this.current} />;
	}

	preview({ title, description, preview, thumb, externalUrl, footer }: Omit<IPreview, 'parser'>): ReactElement {
		return (
			<Preview
				title={title}
				description={description}
				preview={preview}
				thumb={thumb}
				externalUrl={externalUrl}
				footer={footer}
				parser={this.current}
			/>
		);
	}

	markdown({ text }: { text: string }): ReactElement {
		return <Markdown msg={text} />;
	}

	multiStaticSelect(element: IElement, context: BlockContext): ReactElement {
		const [{ loading, value }, action] = useBlockContext({ ...element, actionId: element.actionId || '' }, context);
		const selectedValues = new Set(value);
		const valueFiltered = element?.options?.filter(option => selectedValues.has(option.value));
		return <MultiSelect {...element} value={valueFiltered} onChange={action} context={context} loading={loading} multiselect />;
	}

	staticSelect(element: IElement, context: BlockContext): ReactElement {
		const [{ loading, value }, action] = useBlockContext({ ...element, actionId: element.actionId || '' }, context);
		return <Select {...element} value={value} onChange={action} loading={loading} />;
	}

	radio_button(element: IElement, context: BlockContext): ReactElement {
		const [{ loading, value }, action] = useBlockContext({ ...element, actionId: element.actionId || '' }, context);
		return <RadioButton key={element.actionId} element={element} value={value} loading={loading} onChange={action} />;
	}

	selectInput(element: IElement, context: BlockContext): ReactElement {
		const [{ loading, value }, action] = useBlockContext({ ...element, actionId: element.actionId || '' }, context);
		return <MultiSelect {...element} value={value} onChange={action} context={context} loading={loading} />;
	}

	video_conf(element: IElement & { callId: string }): ReactElement {
		return <VideoConferenceBlock callId={element.callId} blockId={element.blockId!} />;
	}
}

// plain_text and mrkdwn functions are created in MessageParser and the ModalParser's constructor use the same functions
// @ts-ignore
class ModalParser extends UiKitParserModal<ReactElement> {
	constructor() {
		super();
		Object.getOwnPropertyNames(MessageParser.prototype).forEach(method => {
			// @ts-ignore
			ModalParser.prototype[method] = ModalParser.prototype[method] || MessageParser.prototype[method];
		});
	}

	get current() {
		return this as unknown as IParser;
	}

	input({ element, blockId, appId, label, description, hint }: IInputIndex, context: number): ReactElement {
		const [{ error }] = useBlockContext({ ...element, appId, blockId, actionId: element.actionId || '' }, context);
		const { theme } = useContext(ThemeContext);
		return (
			<Input
				parser={this.current}
				element={{ ...element, appId, blockId }}
				{...(label && { label: plainText(label) })}
				{...(description && { description: plainText(description) })}
				{...(hint && { hint: plainText(hint) })}
				error={error}
				theme={theme}
			/>
		);
	}

	image(element: IElement, context: BlockContext): ReactElement {
		return <Image element={element} context={context} />;
	}

	plainInput(element: IElement, context: BlockContext): ReactElement {
		const [{ loading, value, error, setLoading }, action] = useBlockContext(
			{ ...element, actionId: element.actionId || '' },
			context
		);
		const { action: blockAction, appId: appIdFromContext, viewId, submitOnEnter } = useContext(KitContext);
		const { multiline, actionId, placeholder, blockId, appId, dispatchActionConfig } = element;
		const typedValue = useRef(value);
		const contextValue = useRef(value);
		if (contextValue.current !== value) {
			contextValue.current = value;
			typedValue.current = value;
		}
		let onSubmitEditing: (() => void) | undefined;
		if (!multiline) {
			if (Array.isArray(dispatchActionConfig) && dispatchActionConfig.includes('on_enter_pressed')) {
				onSubmitEditing = async () => {
					setLoading(true);
					try {
						await blockAction({ blockId, appId: appId || appIdFromContext, actionId, value: typedValue.current, viewId });
					} catch {
						// do nothing
					} finally {
						setLoading(false);
					}
				};
			} else if (submitOnEnter) {
				onSubmitEditing = () => submitOnEnter();
			}
		}
		return (
			<FormTextInput
				key={actionId}
				testID={actionId ? `uikit-input-${actionId}` : undefined}
				{...(placeholder && { placeholder: plainText(placeholder) })}
				multiline={multiline}
				loading={loading}
				onChangeText={text => {
					typedValue.current = text;
					action({ value: text });
				}}
				onSubmitEditing={onSubmitEditing}
				inputStyle={multiline && styles.multiline}
				containerStyle={styles.input}
				value={value}
				error={{ error }}
			/>
		);
	}
}

export const messageParser = new MessageParser();
export const modalParser = new ModalParser();

export const UiKitMessage = uiKitMessage(messageParser, { engine: 'rocket.chat' }) as any;
export const UiKitModal = uiKitModal(modalParser) as any;

export const UiKitComponent = ({ render, blocks }: any) => render(blocks);
