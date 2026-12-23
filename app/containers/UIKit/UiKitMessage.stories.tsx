import { ScrollView, View } from 'react-native';
import { type ReactElement } from 'react';

import { UiKitMessage } from '.';
import Markdown from '../markdown';
import { colors } from '~/lib/constants/colors';
import { longText } from '~/.rnstorybook/utils';
import {
	BASE_ROW_HEIGHT,
	BASE_ROW_HEIGHT_CONDENSED,
	ResponsiveLayoutContext
} from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { ThemeContext, type TSupportedThemes } from '~/theme';

export default {
	title: 'UIKit/UiKitMessage',
	decorators: [
		(Story: any) => (
			<ResponsiveLayoutContext.Provider
				value={{
					fontScale: 1,
					fontScaleLimited: 1,
					isLargeFontScale: false,
					rowHeight: BASE_ROW_HEIGHT,
					rowHeightCondensed: BASE_ROW_HEIGHT_CONDENSED,
					width: 350,
					height: 800
				}}>
				<Story />
			</ResponsiveLayoutContext.Provider>
		)
	]
};

export const Section = () =>
	UiKitMessage([
		{
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: 'Section'
			}
		}
	]);

export const SectionMarkdownList = () =>
	UiKitMessage([
		{
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: '*List*:\n1. Item'
			}
		}
	]);
SectionMarkdownList.storyName = 'Section + Markdown List';

// App messages are rendered from blocks, so their mrkdwn goes through
// MessageParser.mrkdwn instead of the regular message Markdown path. Both must
// render at the same font size, otherwise app messages look smaller than the
// user's messages in the same list.
const appMessageText =
	'Updating workspace from 8.7.0-rc.1 to 8.7.0-rc.2\n\t\tchanges: https://github.com/RocketChat/Rocket.Chat/compare/8.7.0-rc.1...8.7.0-rc.2\n\t';

export const SectionFontSizeParity = () => (
	<View>
		<Markdown msg='Regular message: the reference font size' />
		{UiKitMessage([
			{
				type: 'section',
				text: {
					type: 'mrkdwn',
					text: 'Section mrkdwn: must match the message above'
				}
			}
		])}
		<Markdown msg={appMessageText} />
		{UiKitMessage([
			{
				type: 'section',
				text: {
					type: 'mrkdwn',
					text: appMessageText
				}
			}
		])}
	</View>
);
SectionFontSizeParity.storyName = 'Section + Message font size parity';

export const SectionOverflow = () =>
	UiKitMessage([
		{
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: 'Section + Overflow'
			},
			accessory: {
				type: 'overflow',
				options: [
					{
						text: {
							type: 'plain_text',
							text: 'Option 1',
							emoji: true
						},
						value: 'value-0'
					},
					{
						text: {
							type: 'plain_text',
							text: 'Option 2',
							emoji: true
						},
						value: 'value-1'
					},
					{
						text: {
							type: 'plain_text',
							text: 'Option 3',
							emoji: true
						},
						value: 'value-2'
					},
					{
						text: {
							type: 'plain_text',
							text: 'Option 4',
							emoji: true
						},
						value: 'value-3'
					}
				]
			}
		}
	]);
SectionOverflow.storyName = 'Section + Overflow';

// FIXME: Commented out because it's breaking jest snapshots
// export const SectionImage = () =>
// 	UiKitMessage([
// 		{
// 			type: 'section',
// 			text: {
// 				type: 'mrkdwn',
// 				text: 'Section + Image'
// 			},
// 			accessory: {
// 				type: 'image',
// 				imageUrl: 'https://raw.githubusercontent.com/RocketChat/Rocket.Chat.Artwork/master/Logos/icon-circle-256.png',
// 				altText: 'plants'
// 			}
// 		}
// 	]);
// SectionImage.storyName = 'Section + image';

export const SectionButton = () =>
	UiKitMessage([
		{
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: 'Section + button'
			},
			accessory: {
				type: 'button',
				text: {
					type: 'plain_text',
					text: 'button'
				}
			}
		}
	]);
SectionButton.storyName = 'Section + button';

export const SectionSelect = () =>
	UiKitMessage([
		{
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: 'Section + select'
			},
			accessory: {
				type: 'static_select',
				options: [
					{
						value: 1,
						text: {
							type: 'plain_text',
							text: 'button'
						}
					},
					{
						value: 2,
						text: {
							type: 'plain_text',
							text: 'second button'
						}
					}
				]
			}
		}
	]);
SectionSelect.storyName = 'Section + Select';

export const SectionDatePicker = () =>
	UiKitMessage([
		{
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: 'Section + DatePicker'
			},
			accessory: {
				type: 'datepicker',
				initial_date: '1990-04-28',
				placeholder: {
					type: 'plain_text',
					text: 'Select a date',
					emoji: true
				}
			}
		}
	]);
SectionDatePicker.storyName = 'Section + DatePicker';

export const SectionTimePicker = () =>
	UiKitMessage([
		{
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: 'Section + TimePicker'
			},
			accessory: {
				type: 'time_picker',
				initialTime: '09:30',
				placeholder: {
					type: 'plain_text',
					text: 'Select a time',
					emoji: true
				}
			}
		}
	]);
SectionTimePicker.storyName = 'Section + TimePicker';

export const SectionMultiSelect = () =>
	UiKitMessage([
		{
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: 'Section + select'
			},
			accessory: {
				type: 'multi_static_select',
				appId: 'app-id',
				blockId: 'block-id',
				actionId: 'action-id',
				initialValue: ['option_1', 'option_2'],
				options: [
					{
						value: 'option_1',
						text: {
							type: 'plain_text',
							text: 'lorem ipsum 🚀',
							emoji: true
						}
					},
					{
						value: 'option_2',
						text: {
							type: 'plain_text',
							text: 'lorem ipsum 🚀',
							emoji: true
						}
					}
				],
				placeholder: {
					type: 'plain_text',
					text: 'Select an item'
				},
				label: {
					type: 'plain_text',
					text: 'Label',
					emoji: true
				}
			}
		},
		{
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: 'Section + select with value undefined'
			},
			accessory: {
				type: 'multi_static_select',
				appId: 'app-id',
				blockId: 'block-id',
				actionId: 'action-id',
				initialValue: undefined,
				options: [
					{
						value: 'option_1',
						text: {
							type: 'plain_text',
							text: 'lorem ipsum 🚀',
							emoji: true
						}
					},
					{
						value: 'option_2',
						text: {
							type: 'plain_text',
							text: 'lorem ipsum 🚀',
							emoji: true
						}
					}
				],
				placeholder: {
					type: 'plain_text',
					text: 'Select an item'
				},
				label: {
					type: 'plain_text',
					text: 'Label',
					emoji: true
				}
			}
		}
	]);
SectionMultiSelect.storyName = 'Section + Multi Select';

// FIXME: Commented out because it's breaking jest snapshots
// export const Image = () =>
// 	UiKitMessage([
// 		{
// 			type: 'image',
// 			title: {
// 				type: 'plain_text',
// 				text: 'Example Image',
// 				emoji: true
// 			},
// 			imageUrl: 'https://raw.githubusercontent.com/RocketChat/Rocket.Chat.Artwork/master/Logos/icon-circle-256.png',
// 			altText: 'Example Image'
// 		}
// 	]);
// Image.storyName = 'Image';

// FIXME: Commented out because it's breaking jest snapshots
// export const Context = () =>
// 	UiKitMessage([
// 		{
// 			type: 'context',
// 			elements: [
// 				{
// 					type: 'image',
// 					title: {
// 						type: 'plain_text',
// 						text: 'Example Image',
// 						emoji: true
// 					},
// 					imageUrl: 'https://raw.githubusercontent.com/RocketChat/Rocket.Chat.Artwork/master/Logos/icon-circle-256.png',
// 					altText: 'Example Image'
// 				},
// 				{
// 					type: 'mrkdwn',
// 					text: 'context'
// 				}
// 			]
// 		}
// 	]);
// Context.storyName = 'Context';

export const ActionButton = () =>
	UiKitMessage([
		{
			type: 'actions',
			elements: [
				{
					type: 'button',
					text: {
						type: 'plain_text',
						emoji: true,
						text: 'Approve'
					},
					style: 'primary',
					value: 'click_me_123'
				},
				{
					type: 'button',
					text: {
						type: 'plain_text',
						emoji: true,
						text: 'Deny'
					},
					style: 'danger',
					value: 'click_me_123'
				},
				{
					type: 'button',
					text: {
						type: 'plain_text',
						emoji: true,
						text: 'Deny'
					},
					style: 'danger',
					value: 'click_me_123'
				},
				{
					type: 'button',
					text: {
						type: 'plain_text',
						emoji: true,
						text: 'Deny'
					},
					style: 'danger',
					value: 'click_me_123'
				},
				{
					type: 'button',
					text: {
						type: 'plain_text',
						emoji: true,
						text: 'Deny'
					},
					style: 'danger',
					value: 'click_me_123'
				},
				{
					type: 'button',
					text: {
						type: 'plain_text',
						emoji: true,
						text: 'Deny'
					},
					style: 'danger',
					value: 'click_me_123'
				},
				{
					type: 'button',
					text: {
						type: 'plain_text',
						emoji: true,
						text: 'Deny'
					},
					style: 'danger',
					value: 'click_me_123'
				}
			]
		}
	]);
ActionButton.storyName = 'Action - Buttons';

export const Fields = () =>
	UiKitMessage([
		{
			type: 'section',
			fields: [
				{
					type: 'plain_text',
					text: '*this is plain_text text*',
					emoji: true
				},
				{
					type: 'plain_text',
					text: '*this is plain_text text*',
					emoji: true
				},
				{
					type: 'plain_text',
					text: '*this is plain_text text*',
					emoji: true
				},
				{
					type: 'plain_text',
					text: '*this is plain_text text*',
					emoji: true
				},
				{
					type: 'plain_text',
					text: '*this is plain_text text*',
					emoji: true
				}
			]
		}
	]);
Fields.storyName = 'Fields';

export const ActionSelect = () =>
	UiKitMessage([
		{
			type: 'actions',
			elements: [
				{
					type: 'conversations_select',
					placeholder: {
						type: 'plain_text',
						text: 'Select a conversation',
						emoji: true
					}
				},
				{
					type: 'channels_select',
					placeholder: {
						type: 'plain_text',
						text: 'Select a channel',
						emoji: true
					}
				},
				{
					type: 'users_select',
					placeholder: {
						type: 'plain_text',
						text: 'Select a user',
						emoji: true
					}
				},
				{
					type: 'static_select',
					placeholder: {
						type: 'plain_text',
						text: 'Select an item',
						emoji: true
					},
					options: [
						{
							text: {
								type: 'plain_text',
								text: 'Excellent item 1',
								emoji: true
							},
							value: 'value-0'
						},
						{
							text: {
								type: 'plain_text',
								text: 'Fantastic item 2',
								emoji: true
							},
							value: 'value-1'
						},
						{
							text: {
								type: 'plain_text',
								text: 'Nifty item 3',
								emoji: true
							},
							value: 'value-2'
						},
						{
							text: {
								type: 'plain_text',
								text: 'Pretty good item 4',
								emoji: true
							},
							value: 'value-3'
						}
					]
				}
			]
		}
	]);
ActionSelect.storyName = 'Action - Select';

const getInfoCardAction = ({
	appId,
	blockId,
	icon,
	label
}: {
	appId?: string;
	blockId?: string;
	icon: string;
	label?: string;
}) => ({
	type: 'icon_button',
	actionId: 'open-history',
	...(appId ? { appId } : {}),
	...(blockId ? { blockId } : {}),
	label: label ?? 'Call history',
	icon: {
		type: 'icon',
		icon,
		variant: 'default'
	}
});

const ThemedStory = ({ theme, story }: { theme: TSupportedThemes; story: () => ReactElement }) => (
	<ThemeContext.Provider value={{ theme, colors: colors[theme] }}>
		<View style={{ padding: 10, gap: 10, backgroundColor: colors[theme].surfaceTint }}>{story()}</View>
	</ThemeContext.Provider>
);

const ThemedStoryInfoCardList = () => (
	<>
		{UiKitMessage([
			{
				type: 'info_card',
				appId: 'media-call-core',
				blockId: 'ended-call',
				rows: [
					{
						background: 'default',
						elements: [
							{ type: 'icon', icon: 'phone-off', framed: true, variant: 'secondary' },
							{ type: 'mrkdwn', text: 'Call ended', i18n: { key: 'Call_ended_bold' } }
						],
						action: getInfoCardAction({ appId: 'media-call-core', blockId: 'ended-call', icon: 'info' })
					},
					{
						background: 'secondary',
						elements: [{ type: 'mrkdwn', text: '*00:06*' }]
					}
				]
			}
		])}
		{UiKitMessage([
			{
				type: 'info_card',
				appId: 'media-call-core',
				blockId: 'transferred-call',
				rows: [
					{
						background: 'default',
						elements: [
							{ type: 'icon', icon: 'arrow-forward', framed: true, variant: 'secondary' },
							{ type: 'mrkdwn', text: 'Call transferred', i18n: { key: 'Call_transferred_bold' } }
						]
					},
					{
						background: 'secondary',
						elements: [{ type: 'mrkdwn', text: '*00:06*' }]
					}
				]
			}
		])}
		{UiKitMessage([
			{
				type: 'info_card',
				appId: 'media-call-core',
				blockId: 'not-answered-call',
				rows: [
					{
						background: 'default',
						elements: [
							{ type: 'icon', icon: 'phone-question-mark', framed: true, variant: 'warning' },
							{ type: 'mrkdwn', text: 'Call not answered', i18n: { key: 'Call_not_answered_bold' } }
						],
						action: getInfoCardAction({ appId: 'media-call-core', blockId: 'not-answered-call', icon: 'info' })
					}
				]
			}
		])}
		{UiKitMessage([
			{
				type: 'info_card',
				appId: 'media-call-core',
				blockId: 'failed-call',
				rows: [
					{
						background: 'default',
						elements: [
							{ type: 'icon', icon: 'phone-issue', framed: true, variant: 'danger' },
							{ type: 'mrkdwn', text: 'Call failed', i18n: { key: 'Call_failed_bold' } }
						]
					}
				]
			}
		])}
	</>
);
export const InfoCard = () => (
	<ScrollView>
		<ThemedStory theme={'light'} story={ThemedStoryInfoCardList} />
		<ThemedStory theme={'dark'} story={ThemedStoryInfoCardList} />
		<ThemedStory theme={'black'} story={ThemedStoryInfoCardList} />
	</ScrollView>
);

InfoCard.storyName = 'UIKit/UiKitMessage/Info Card';

export const InfoCardIcons = () =>
	UiKitMessage([
		{
			type: 'info_card',
			blockId: 'multiple-icons',
			rows: [
				{
					background: 'default',
					elements: [
						{ type: 'plain_text', text: 'Framed icons' },
						{ type: 'icon', icon: 'phone-off', variant: 'default', framed: true },
						{ type: 'icon', icon: 'clock', variant: 'warning', framed: true },
						{ type: 'icon', icon: 'phone-question-mark', variant: 'warning', framed: true },
						{ type: 'icon', icon: 'phone-issue', variant: 'danger', framed: true }
					]
				},
				{
					background: 'secondary',
					elements: [
						{ type: 'plain_text', text: 'Icons' },
						{ type: 'icon', icon: 'phone-off', variant: 'default' },
						{ type: 'icon', icon: 'clock', variant: 'warning' },
						{ type: 'icon', icon: 'phone-question-mark', variant: 'warning' },
						{ type: 'icon', icon: 'phone-issue', variant: 'danger' },
						{ type: 'icon', icon: 'info', variant: 'secondary' }
					]
				}
			]
		}
	]);
InfoCardIcons.storyName = 'Info Card - Icons';

export const InfoCardI18n = () =>
	UiKitMessage([
		{
			type: 'info_card',
			blockId: 'i18n-keys',
			rows: [
				{
					background: 'default',
					elements: [{ type: 'mrkdwn', text: 'Call ended', i18n: { key: 'Call_ended_bold' } }]
				},
				{
					background: 'default',
					elements: [{ type: 'mrkdwn', text: 'Call failed', i18n: { key: 'Call_failed_bold' } }]
				},
				{
					background: 'default',
					elements: [{ type: 'mrkdwn', text: 'Call not answered', i18n: { key: 'Call_not_answered_bold' } }]
				},
				{
					background: 'default',
					elements: [{ type: 'mrkdwn', text: 'Call transferred', i18n: { key: 'Call_transferred_bold' } }]
				}
			]
		}
	]);
InfoCardI18n.storyName = 'Info Card - i18n';

export const InfoCardLongText = () =>
	UiKitMessage([
		{
			type: 'info_card',
			appId: 'media-call-core',
			blockId: 'edge-action-no-ids',
			rows: [
				{
					background: 'default',
					elements: [
						{ type: 'icon', icon: 'phone-question-mark', variant: 'warning' },
						{
							type: 'plain_text',
							text: longText
						}
					],
					action: getInfoCardAction({ icon: 'info', label: 'Details' })
				},
				{
					background: 'secondary',
					elements: [{ type: 'plain_text', text: longText }]
				}
			]
		}
	]);
InfoCardLongText.storyName = 'Info Card - Long text';

export const MarkdownBlock = () =>
	UiKitMessage([
		{
			type: 'markdown',
			appId: 'pr-status',
			blockId: 'markdown',
			text: '**Bold** text with a [link](https://rocket.chat)\nand a second line'
		}
	]);
MarkdownBlock.storyName = 'Markdown block';

const previewFooter = {
	type: 'context',
	appId: 'pr-status',
	blockId: 'footer',
	elements: [{ type: 'mrkdwn', text: '[diegolmello](https://github.com/diegolmello) · 🟢 Open · ✅ Ready to merge · +229 −134' }]
};

export const PreviewWithImage = () =>
	UiKitMessage([
		{
			type: 'preview',
			appId: 'pr-status',
			blockId: 'preview-image',
			title: [{ type: 'plain_text', text: '#7940 chore: bump react-native-reanimated to 4.8.0 and worklets to 0.14.0' }],
			description: [{ type: 'mrkdwn', text: '🟡 CI running · 19/26 done\n➖ No reviews' }],
			externalUrl: 'https://github.com/RocketChat/Rocket.Chat.ReactNative/pull/7940',
			preview: { url: 'https://picsum.photos/1200/600', dimensions: { width: 1200, height: 600 } },
			footer: previewFooter
		}
	]);
PreviewWithImage.storyName = 'Preview - Image';

export const PreviewWithThumb = () =>
	UiKitMessage([
		{
			type: 'preview',
			appId: 'pr-status',
			blockId: 'preview-thumb',
			title: [{ type: 'mrkdwn', text: '*Rocket.Chat* release notes' }],
			description: [{ type: 'plain_text', text: longText }],
			thumb: { url: 'https://picsum.photos/200' },
			footer: previewFooter
		}
	]);
PreviewWithThumb.storyName = 'Preview - Thumb';

export const PreviewTextOnly = () =>
	UiKitMessage([
		{
			type: 'preview',
			appId: 'pr-status',
			blockId: 'preview-text',
			title: [{ type: 'plain_text', text: 'Preview without image or link' }],
			description: [{ type: 'plain_text', text: 'Description' }]
		}
	]);
PreviewTextOnly.storyName = 'Preview - Text only';
