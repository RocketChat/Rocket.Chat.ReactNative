import { type ComponentRef, forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { TextInput, StyleSheet, type TextInputProps, Text, View } from 'react-native';
import { useDebouncedCallback } from 'use-debounce';
import { useDispatch } from 'react-redux';
import { type RouteProp, useFocusEffect, useRoute } from '@react-navigation/native';

import { textInputDebounceTime } from '~/lib/constants/debounceConfig';
import I18n from '~/i18n';
import {
	type IAutocompleteItemProps,
	type IComposerInput,
	type IComposerInputProps,
	type IInputSelection,
	type TSetInput
} from '../interfaces';
import { useAutocompleteParams, useFocused, useMessageComposerApi } from '../context';
import { fetchIsAllOrHere } from '../helpers/fetchIsAllOrHere';
import { getMentionRegexp } from '../helpers/getMentionRegexp';
import { disablesKeyboardCorrections, getAutocompleteTrigger } from '../helpers/getAutocompleteTrigger';
import { useAutoSaveDraft } from '../hooks/useAutoSaveDraft';
import sharedStyles from '~/views/Styles';
import { useTheme } from '~/theme';
import { userTyping } from '~/actions/room';
import { parseJson } from '~/lib/methods/helpers/parseJson';
import { MAX_HEIGHT, MIN_HEIGHT, NO_CANNED_RESPONSES, MARKDOWN_STYLES } from '../constants';
import database from '~/lib/database';
import Navigation from '~/lib/navigation/appNavigation';
import { emitter, type TEmitterEvents } from '~/lib/methods/helpers/emitter';
import { useComposerRid, useComposerRoomTitle, useComposerSharing, useComposerTmid, useComposerType } from '../ComposerStore';
import { useMessageAction, useMessageActionStoreApi } from '~/containers/message/stores/MessageActionStore';
import { getMessageById } from '~/lib/database/services/Message';
import { withTriggerId } from '~/lib/apps/actions';
import { executeCommandPreview } from '~/lib/services/restApi';
import log from '~/lib/methods/helpers/log';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { useAltTextSupported } from '~/lib/hooks/useAltTextSupported';
import { type ChatsStackParamList } from '~/stacks/types';
import { loadDraftMessage } from '~/lib/methods/draftMessage';
import useIOSBackSwipeHandler from '../hooks/useIOSBackSwipeHandler';
import { isExternalKeyboardConnected } from '~/lib/methods/helpers/externalInput';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import { PasteMediaInput } from './PasteMediaInput';

const defaultSelection: IInputSelection = { start: 0, end: 0 };

const allowGrowingFromEmptyText = (input: ComponentRef<typeof TextInput> | null) => {
	input?.setNativeProps?.({ text: ' ' });
	input?.setNativeProps?.({ text: '' });
};

export const ComposerInput = memo(
	forwardRef<IComposerInput, IComposerInputProps>(({ inputRef }, ref) => {
		const { colors, theme } = useTheme();
		const rid = useComposerRid();
		const tmid = useComposerTmid();
		const sharing = useComposerSharing();
		const messageActionStore = useMessageActionStoreApi();
		const roomTitle = useComposerRoomTitle();
		const t = useComposerType();
		const action = useMessageAction();
		const focused = useFocused();
		const { setFocused, setMicOrSend, setAutocompleteParams, setDraftLoaded } = useMessageComposerApi();
		const autocompleteType = useAutocompleteParams()?.type;
		const textRef = useRef('');
		const rawTextRef = useRef('');
		const firstRender = useRef(true);
		const isMountedRef = useRef(false);
		const selectionRef = useRef<IInputSelection>(defaultSelection);
		const dispatch = useDispatch();
		const isMasterDetail = useMasterDetail();
		const altTextSupported = useAltTextSupported();
		const [isEmpty, setIsEmpty] = useState(true);
		const [typingAutocompleteWord, setTypingAutocompleteWord] = useState(false);
		const keyboardCorrectionsOff = isIOS ? typingAutocompleteWord : !!autocompleteType;
		const placeholder = tmid
			? I18n.t('Add_thread_reply')
			: I18n.t('Message_roomname', { roomName: (t === 'd' ? '@' : '#') + roomTitle });
		const route = useRoute<RouteProp<ChatsStackParamList, 'RoomView'>>();
		const usedCannedResponse = route.params?.usedCannedResponse;
		const previousActionRef = useRef(action);

		const { saveDraft } = useAutoSaveDraft(textRef);

		// workaround to handle issues with iOS back swipe navigation
		const { iOSBackSwipe } = useIOSBackSwipeHandler();

		const syncKeyboardCorrections = useCallback(
			(text: string, selection: IInputSelection) => {
				setTypingAutocompleteWord(disablesKeyboardCorrections(text, selection, { roomType: t, sharing }));
			},
			[t, sharing]
		);

		const syncTextState = useCallback(
			(text: string, selection: IInputSelection = { start: text.length, end: text.length }) => {
				const message = text.trim();
				textRef.current = message;
				setMicOrSend(message.length === 0 ? 'mic' : 'send');
				setIsEmpty(text.length === 0);
				rawTextRef.current = text;
				syncKeyboardCorrections(text, selection);
			},
			[setMicOrSend, syncKeyboardCorrections]
		);

		const setInput: TSetInput = useCallback(
			(text, selection, forceUpdateDraftMessage) => {
				if (forceUpdateDraftMessage) {
					saveDraft();
				}

				if (text) {
					inputRef.current?.setNativeProps?.({ text });
				} else {
					inputRef.current?.clear();
					allowGrowingFromEmptyText(inputRef.current);
				}

				if (selection) {
					// setSelection won't trigger onSelectionChange, so we need it to be ran after new text is set
					setTimeout(() => {
						inputRef.current?.setSelection?.(selection.start, selection.end);
						selectionRef.current = selection;
						syncKeyboardCorrections(rawTextRef.current, selection);
					}, 50);
				}
				syncTextState(text, selection);
			},
			[saveDraft, inputRef, syncTextState, syncKeyboardCorrections]
		);

		const focus = (delay = 300) => {
			setTimeout(() => {
				if (inputRef.current) {
					inputRef.current.focus();
				}
			}, delay);
		};

		const stopAutocomplete = () => {
			setAutocompleteParams({ text: '', type: null, params: '' });
		};

		const handleTyping = (isTyping: boolean) => {
			if (sharing || !rid) return;
			dispatch(userTyping(rid, isTyping, tmid ? { tmid } : {}));
		};

		const debouncedOnChangeText = useDebouncedCallback(async (text: string) => {
			const isTextEmpty = text.length === 0;
			handleTyping(!isTextEmpty);
			if (isTextEmpty || !focused) {
				stopAutocomplete();
				return;
			}
			const trigger = getAutocompleteTrigger(text, selectionRef.current, { roomType: t, sharing });
			if (!trigger) {
				stopAutocomplete();
				return;
			}
			if (trigger.type === '/') {
				const commandParameter = text.match(/^\/([a-z0-9._-]+) (.+)/im);
				if (commandParameter) {
					const db = database.active;
					const [, command, params] = commandParameter;
					const commandsCollection = db.get('slash_commands');
					try {
						const commandRecord = await commandsCollection.find(command);
						if (commandRecord.providesPreview) {
							setAutocompleteParams({ params, text: command, type: '/preview' });
						}
						return;
					} catch (e) {
						// do nothing
					}
				}
			}
			setAutocompleteParams(trigger);
		}, textInputDebounceTime);

		const onChangeText: TextInputProps['onChangeText'] = text => {
			debouncedOnChangeText(text);
			if (!text) {
				inputRef.current?.setNativeProps?.({ text: '' });
			}
			syncTextState(text, selectionRef.current);
		};

		const onSelectionChange: TextInputProps['onSelectionChange'] = e => {
			selectionRef.current = e.nativeEvent.selection;
			syncKeyboardCorrections(rawTextRef.current, e.nativeEvent.selection);
		};

		const onFocus: TextInputProps['onFocus'] = () => {
			setFocused(true);
		};

		const onBlur: TextInputProps['onBlur'] = () => {
			if (!iOSBackSwipe.current && !isExternalKeyboardConnected()) {
				setFocused(false);
				stopAutocomplete();
			}
		};

		const onAutocompleteItemSelected: IAutocompleteItemProps['onPress'] = async item => {
			if (item.type === 'loading') {
				return null;
			}

			// If it's slash command preview, we need to execute the command
			if (item.type === '/preview') {
				try {
					if (!rid) return;
					const db = database.active;
					const commandsCollection = db.get('slash_commands');
					const commandRecord = await commandsCollection.find(item.text);
					const { appId } = commandRecord;
					withTriggerId(appId, triggerId =>
						executeCommandPreview(item.text, item.params, rid, item.preview, triggerId, tmid)
					).catch(log);
				} catch (e) {
					log(e);
				}
				requestAnimationFrame(() => {
					stopAutocomplete();
					setInput('', { start: 0, end: 0 });
				});
				return;
			}

			// If it's canned response, but there's no canned responses, we open the canned responses view
			if (item.type === '!' && item.id === NO_CANNED_RESPONSES) {
				const params = { rid };
				if (isMasterDetail) {
					Navigation.navigate('ModalStackNavigator', { screen: 'CannedResponsesListView', params });
				} else {
					Navigation.navigate('CannedResponsesListView', params);
				}
				stopAutocomplete();
				return;
			}

			const text = textRef.current;
			const { start, end } = selectionRef.current;
			const cursor = Math.max(start, end);
			const regexp = getMentionRegexp();
			let textBeforeMention = text.substr(0, cursor).replace(regexp, '');
			// Remove the ! after select the canned response
			if (item.type === '!') {
				const lastIndexOfExclamation = text.lastIndexOf('!', cursor);
				textBeforeMention = text.substr(0, lastIndexOfExclamation).replace(regexp, '');
			}
			let mention = '';
			switch (item.type) {
				case '@':
					mention = fetchIsAllOrHere(item) ? item.title : item.subtitle || item.title;
					break;
				case '#':
					mention = item.subtitle ? item.subtitle : '';
					break;
				case ':':
					mention = `${typeof item.emoji === 'string' ? item.emoji : item.emoji.name}:`;
					break;
				case '/':
					mention = item.title;
					break;
				case '!':
					mention = item.subtitle ? item.subtitle : '';
					break;
				default:
					mention = '';
			}
			const newText = `${textBeforeMention}${mention} ${text.slice(cursor)}`;

			const newCursor = textBeforeMention.length + mention.length + 1;
			setInput(newText, { start: newCursor, end: newCursor });
			focus();
			requestAnimationFrame(() => {
				stopAutocomplete();
			});
		};

		useEffect(() => allowGrowingFromEmptyText(inputRef.current), [inputRef]);

		useEffect(() => {
			isMountedRef.current = true;
			return () => {
				isMountedRef.current = false;
				setDraftLoaded(false);
			};
		}, [setDraftLoaded]);

		// Draft/Canned Responses
		useEffect(() => {
			const setDraftMessage = async () => {
				const draftMessage = await loadDraftMessage({ rid, tmid });
				if (draftMessage) {
					const parsedDraft = parseJson(draftMessage);
					if (parsedDraft?.msg || parsedDraft?.quotes) {
						if (sharing) return;
						messageActionStore.getState().actions.setQuoteMessageIds(parsedDraft.quotes || []);
						setInput(parsedDraft.msg || '');
					} else {
						setInput(draftMessage);
					}
				}
			};

			if (action?.kind !== 'edit' && firstRender.current) {
				firstRender.current = false;
				setDraftMessage().finally(() => {
					if (isMountedRef.current) {
						setDraftLoaded(true);
					}
				});
			}
			if (sharing) return;
			if (usedCannedResponse) setInput(usedCannedResponse);
		}, [action?.kind, rid, tmid, usedCannedResponse]);

		// Edit/quote
		useEffect(() => {
			const fetchMessageAndSetInput = async (messageId: string) => {
				const message = await getMessageById(messageId, tmid);
				if (message) {
					setInput(message?.msg || (altTextSupported ? '' : message?.attachments?.[0]?.description || ''));
				}
			};

			const previousAction = previousActionRef.current;
			previousActionRef.current = action;

			if (sharing) return;

			if (previousAction?.kind === 'edit' && action?.kind !== 'edit') {
				setInput('');
				return;
			}
			if (action?.kind === 'edit') {
				focus();
				fetchMessageAndSetInput(action.messageId);
				return;
			}
			if (action?.kind === 'quote' && action.messageIds.length) {
				focus();
			}
		}, [action, tmid]);

		useFocusEffect(
			useCallback(() => {
				const addMarkdown = ({ style }: TEmitterEvents['addMarkdown']) => {
					const { start, end } = selectionRef.current;
					const text = textRef.current;
					const markdown = MARKDOWN_STYLES[style];
					const newText = `${text.substr(0, start)}${markdown}${text.substr(start, end - start)}${markdown}${text.substr(end)}`;
					setInput(newText, {
						start: start + markdown.length,
						end: start === end ? start + markdown.length : end + markdown.length
					});
				};
				const toolbarMention = () => {
					if (autocompleteType) {
						return;
					}
					const { start, end } = selectionRef.current;
					const text = rawTextRef.current;
					const newText = `${text.substr(0, start)}@${text.substr(start, end - start)}${text.substr(end)}`;
					setInput(newText, { start: start + 1, end: start === end ? start + 1 : end + 1 });
					setAutocompleteParams({ text: '', type: '@' });
				};
				emitter.on('addMarkdown', addMarkdown);
				emitter.on('toolbarMention', toolbarMention);
				return () => {
					emitter.off('addMarkdown', addMarkdown);
					emitter.off('toolbarMention', toolbarMention);
				};
			}, [autocompleteType, setInput, setAutocompleteParams])
		);

		useImperativeHandle(ref, () => ({
			getTextAndClear: () => {
				const text = textRef.current;
				setInput('', undefined, true);
				return text;
			},
			getText: () => textRef.current,
			getSelection: () => selectionRef.current,
			setInput,
			onAutocompleteItemSelected,
			focus
		}));

		const textInput = (
			<TextInput
				style={[styles.textInput, { color: colors.fontDefault }]}
				accessibilityLabel={placeholder}
				ref={component => {
					inputRef.current = component;
				}}
				blurOnSubmit={false}
				onChangeText={onChangeText}
				onSelectionChange={onSelectionChange}
				onFocus={onFocus}
				onBlur={onBlur}
				underlineColorAndroid='transparent'
				defaultValue=''
				multiline
				autoComplete={keyboardCorrectionsOff ? 'off' : undefined}
				autoCorrect={keyboardCorrectionsOff ? false : undefined}
				autoCapitalize={keyboardCorrectionsOff ? 'none' : undefined}
				keyboardAppearance={theme === 'light' ? 'light' : 'dark'}
				// eslint-disable-next-line no-nested-ternary
				testID={`message-composer-input${tmid ? '-thread' : sharing ? '-share' : ''}`}
			/>
		);

		return (
			<View style={styles.container}>
				{sharing ? textInput : <PasteMediaInput>{textInput}</PasteMediaInput>}
				{isEmpty ? (
					<Text
						style={[styles.placeholder, { color: colors.fontAnnotation }]}
						numberOfLines={1}
						accessibilityElementsHidden
						importantForAccessibility='no-hide-descendants'>
						{placeholder}
					</Text>
				) : null}
			</View>
		);
	})
);

const composerText = {
	fontSize: 16,
	...sharedStyles.textRegular,
	lineHeight: 22
};

const styles = StyleSheet.create({
	container: {
		flex: 1
	},
	textInput: {
		minHeight: MIN_HEIGHT,
		maxHeight: MAX_HEIGHT,
		paddingTop: 12,
		paddingBottom: 12,
		paddingHorizontal: 0,
		textAlignVertical: 'center',
		...composerText
	},
	placeholder: {
		position: 'absolute',
		top: 12,
		left: 0,
		right: 0,
		pointerEvents: 'none',
		...composerText
	}
});
