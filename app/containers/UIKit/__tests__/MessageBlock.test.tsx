import { useState } from 'react';
import { Provider } from 'react-redux';
import { StyleSheet } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import Clipboard from '@react-native-clipboard/clipboard';

import { MessageBlock, ModalBlockWithContext } from '../MessageBlock';
import { mockedStore } from '~/reducers/mockedStore';
import openLink from '~/lib/methods/helpers/openLink';
import EventEmitter from '~/lib/methods/helpers/events';
import { LISTENER } from '~/containers/Toast';
import I18n from '~/i18n';

jest.mock('~/lib/methods/helpers/openLink', () => ({ __esModule: true, default: jest.fn() }));

const withoutMarkdownEscapes = (text: string) => text.replace(/\\([!-/:-@[-`{-~])/g, '$1');

const missedCallCard = {
	appId: 'media-call-core',
	blockId: 'missed-call',
	type: 'info_card',
	rows: [
		{
			background: 'default',
			elements: [
				{ type: 'icon', icon: 'phone-off', variant: 'danger', framed: true },
				{ type: 'mrkdwn', text: '*Voice call not answered*' }
			]
		}
	]
};

const prStatusBlocks = [
	{
		type: 'markdown',
		appId: 'pr-status',
		blockId: 'pr-status:text',
		text: '[https://github.com/RocketChat/Rocket.Chat.ReactNative/pull/7940](github.com/RocketChat/Rocket.Chat.ReactNative/pull/7940)'
	},
	{
		type: 'preview',
		appId: 'pr-status',
		blockId: 'pr-status:preview',
		title: [{ type: 'plain_text', text: '#7940 chore: bump react-native-reanimated to 4.8.0' }],
		description: [{ type: 'mrkdwn', text: '🟡 CI running · 19/26 done\n➖ No reviews' }],
		externalUrl: 'https://github.com/RocketChat/Rocket.Chat.ReactNative/pull/7940',
		preview: {
			url: 'https://opengraph.githubassets.com/96def5ea/RocketChat/Rocket.Chat.ReactNative/pull/7940',
			dimensions: { width: 1200, height: 600 }
		},
		footer: {
			type: 'context',
			appId: 'pr-status',
			blockId: 'pr-status:footer',
			elements: [{ type: 'mrkdwn', text: '[diegolmello](https://github.com/diegolmello) · 🟢 Open · ✅ Ready to merge' }]
		}
	},
	{
		type: 'actions',
		appId: 'pr-status',
		blockId: 'pr-status:actions',
		elements: [
			{
				type: 'button',
				appId: 'pr-status',
				blockId: 'pr-status:actions',
				actionId: 'pr-status:refresh',
				value: 'RocketChat/Rocket.Chat.ReactNative#7940',
				text: { type: 'plain_text', text: 'Refresh' }
			}
		]
	}
];

const [, previewBlock] = prStatusBlocks;

const blocksMessage = (blocks: object[]) => (
	<Provider store={mockedStore}>
		<MessageBlock blocks={blocks} context={{ appId: 'pr-status', rid: 'room-1', action: jest.fn() }} />
	</Provider>
);

const renderBlocksMessage = (blocks: object[]) => render(blocksMessage(blocks));

const imageWithUri = (uri: string) => {
	const image = screen.UNSAFE_queryAllByType(ExpoImage).find(({ props }) => props.source?.uri === uri);
	if (!image) {
		throw new Error(`No image with uri ${uri}`);
	}
	return image;
};

const sectionBlock = { type: 'section', blockId: 'section', text: { type: 'plain_text', text: 'Section text' } };

const expectNoKeyWarning = (consoleError: jest.SpyInstance) =>
	expect(consoleError.mock.calls.flat().join(' ')).not.toContain('unique "key"');

describe('MessageBlock', () => {
	let consoleError: jest.SpyInstance;

	beforeEach(() => {
		consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
	});

	afterEach(() => {
		consoleError.mockRestore();
	});

	it('renders several blocks without key warnings', () => {
		render(
			<Provider store={mockedStore}>
				<MessageBlock
					blocks={[missedCallCard, { type: 'divider', blockId: 'divider' }, { ...missedCallCard, blockId: 'second' }]}
					context={{ appId: 'media-call-core', rid: 'room-1', action: jest.fn() }}
				/>
			</Provider>
		);

		expect(screen.getAllByText(/Voice call not answered/)).toHaveLength(2);
		expectNoKeyWarning(consoleError);
	});

	it('renders the markdown, preview and actions blocks of a Blocks Message', () => {
		renderBlocksMessage(prStatusBlocks);

		expect(
			screen.getByText('https://github.com/RocketChat/Rocket.Chat.ReactNative/pull/7940', { normalizer: withoutMarkdownEscapes })
		).toBeOnTheScreen();
		expect(screen.getByText('#7940 chore: bump react-native-reanimated to 4.8.0')).toBeOnTheScreen();
		expect(screen.getByText(/CI running · 19\/26 done/)).toBeOnTheScreen();
		expect(screen.getByText(/No reviews/)).toBeOnTheScreen();
		expect(screen.getByText(/Open · ✅ Ready to merge/)).toBeOnTheScreen();
		expect(screen.getByText('Refresh')).toBeOnTheScreen();
		expectNoKeyWarning(consoleError);
	});

	it('opens the preview external URL when the card is tapped', () => {
		renderBlocksMessage(prStatusBlocks);

		fireEvent.press(screen.getByText('#7940 chore: bump react-native-reanimated to 4.8.0'));

		expect(openLink).toHaveBeenCalledWith('https://github.com/RocketChat/Rocket.Chat.ReactNative/pull/7940', 'light');
	});

	it.each([
		['without title or description', {}],
		['with null title and description', { title: null, description: null }]
	])('renders a preview block sent %s', (_, titleAndDescription) => {
		renderBlocksMessage([
			{ type: 'preview', appId: 'pr-status', blockId: 'preview', footer: previewBlock.footer, ...titleAndDescription }
		]);

		expect(screen.getByText(/Open · ✅ Ready to merge/)).toBeOnTheScreen();
	});

	it('copies the preview external URL when the card is long-pressed', () => {
		const emit = jest.spyOn(EventEmitter, 'emit');
		renderBlocksMessage(prStatusBlocks);

		fireEvent(screen.getByText('#7940 chore: bump react-native-reanimated to 4.8.0'), 'longPress');

		expect(Clipboard.setString).toHaveBeenCalledWith('https://github.com/RocketChat/Rocket.Chat.ReactNative/pull/7940');
		expect(emit).toHaveBeenCalledWith(LISTENER, { message: 'Copied to clipboard!' });
		emit.mockRestore();
	});

	it('loads the new preview image after a failed one is replaced', () => {
		const failedUrl = 'https://example.com/failed.png';
		const replacedUrl = 'https://example.com/replaced.png';
		const view = renderBlocksMessage([
			{ ...previewBlock, preview: { url: failedUrl, dimensions: { width: 1200, height: 600 } } }
		]);
		fireEvent(imageWithUri(failedUrl), 'error');

		view.rerender(blocksMessage([{ ...previewBlock, preview: { url: replacedUrl, dimensions: { width: 1200, height: 600 } } }]));

		expect(imageWithUri(replacedUrl)).toBeTruthy();
	});

	it('ignores preview image dimensions of zero', () => {
		const url = 'https://example.com/zero.png';
		renderBlocksMessage([{ ...previewBlock, preview: { url, dimensions: { width: 1200, height: 0 } } }]);

		const imageStyle = StyleSheet.flatten(imageWithUri(url).props.style);
		expect(imageStyle.aspectRatio).toBeUndefined();
	});

	it('renders modal blocks without key warnings', () => {
		render(
			<Provider store={mockedStore}>
				<ModalBlockWithContext blocks={[sectionBlock, { ...sectionBlock, blockId: 'second' }]} />
			</Provider>
		);

		expect(screen.getAllByText('Section text')).toHaveLength(2);
		expectNoKeyWarning(consoleError);
	});

	it('lets a modal radio take another option once its first action settles', async () => {
		const option = (value: string) => ({ text: { type: 'plain_text', text: value }, value });
		const blocks = [
			{
				type: 'input',
				blockId: 'question',
				label: { type: 'plain_text', text: 'Question' },
				element: { type: 'radio_button', actionId: 'q', options: [option('yes'), option('no')] }
			}
		];
		const Modal = () => {
			const [values, setValues] = useState({});
			const state = ({ actionId, value, blockId }: { actionId: string; value: string; blockId: string }) =>
				setValues(current => ({ ...current, [actionId]: { value, blockId } }));
			return <ModalBlockWithContext blocks={blocks} state={state} values={values} />;
		};
		render(
			<Provider store={mockedStore}>
				<Modal />
			</Provider>
		);

		act(() => {
			fireEvent.press(screen.getByTestId('uikit-radio-q-yes'));
		});
		await act(async () => {});

		expect(screen.getByTestId('uikit-radio-q-no')).not.toBeDisabled();
	});

	it('restores a message radio and re-enables it when its action is rejected', async () => {
		const yes = { text: { type: 'plain_text', text: 'Yes' }, value: 'yes' };
		const no = { text: { type: 'plain_text', text: 'No' }, value: 'no' };
		const blocks = [
			{
				type: 'actions',
				blockId: 'question',
				elements: [{ type: 'radio_button', actionId: 'q', initialOption: yes, options: [yes, no] }]
			}
		];
		const action = jest.fn().mockRejectedValue(new Error('offline'));
		render(
			<Provider store={mockedStore}>
				<MessageBlock blocks={blocks} context={{ appId: 'app', rid: 'room-1', action }} />
			</Provider>
		);

		await act(() => fireEvent.press(screen.getByTestId('uikit-radio-q-no')));

		expect(action).toHaveBeenCalledWith(expect.objectContaining({ actionId: 'q', value: 'no' }));
		expect(screen.getByTestId('uikit-radio-q-yes')).toBeChecked();
		expect(screen.getByTestId('uikit-radio-q-no')).not.toBeChecked();
		expect(screen.getByTestId('uikit-radio-q-no')).not.toBeDisabled();
	});

	it('does not carry a radio selection over to a different radio that replaces it in the same block', async () => {
		const radioBlock = (actionId: string) => ({
			type: 'input',
			blockId: 'question',
			label: { type: 'plain_text', text: actionId },
			element: {
				type: 'radio_button',
				actionId,
				options: [
					{ text: { type: 'plain_text', text: 'Yes' }, value: 'yes' },
					{ text: { type: 'plain_text', text: 'No' }, value: 'no' }
				]
			}
		});
		const modal = (actionId: string) => (
			<Provider store={mockedStore}>
				<ModalBlockWithContext blocks={[radioBlock(actionId)]} state={jest.fn()} values={{}} />
			</Provider>
		);
		const { rerender } = render(modal('first'));

		await act(() => fireEvent.press(screen.getByTestId('uikit-radio-first-yes')));
		expect(screen.getByTestId('uikit-radio-first-yes')).toBeChecked();

		rerender(modal('second'));

		expect(screen.getByTestId('uikit-radio-second-yes')).not.toBeChecked();
	});

	describe('when a block action fails', () => {
		const refreshBlocks = [
			{
				type: 'actions',
				blockId: 'actions',
				elements: [
					{
						type: 'button',
						appId: 'app',
						blockId: 'actions',
						actionId: 'refresh',
						text: { type: 'plain_text', text: 'Refresh' }
					}
				]
			}
		];

		const toastMessages = (emit: jest.SpyInstance) =>
			emit.mock.calls.filter(([event]) => event === LISTENER).map(([, payload]) => payload.message);

		let emit: jest.SpyInstance;

		beforeEach(() => {
			emit = jest.spyOn(EventEmitter, 'emit');
		});

		afterEach(() => {
			emit.mockRestore();
		});

		const renderMessage = (action: jest.Mock) =>
			render(
				<Provider store={mockedStore}>
					<MessageBlock blocks={refreshBlocks} context={{ appId: 'app', rid: 'room-1', action }} />
				</Provider>
			);

		const renderModal = (action: jest.Mock) =>
			render(
				<Provider store={mockedStore}>
					<ModalBlockWithContext blocks={refreshBlocks} action={action} state={jest.fn()} values={{}} />
				</Provider>
			);

		it.each([
			['a message', renderMessage],
			['a modal', renderModal]
		])('shows one error toast and re-enables the button when the action of %s is rejected', async (_, renderBlock) => {
			renderBlock(jest.fn().mockRejectedValue(new Error('offline')));

			await act(() => fireEvent.press(screen.getByText('Refresh')));

			expect(toastMessages(emit)).toEqual([I18n.t('App_action_error')]);
			expect(screen.getByText('Refresh')).toBeOnTheScreen();
		});

		it.each([
			['a string', 'boom'],
			['undefined', undefined]
		])('shows the error toast when the action is rejected with %s', async (_, reason) => {
			renderMessage(jest.fn().mockRejectedValue(reason));

			await act(() => fireEvent.press(screen.getByText('Refresh')));

			expect(toastMessages(emit)).toEqual([I18n.t('App_action_error')]);
		});

		it.each([
			['a message', renderMessage],
			['a modal', renderModal]
		])('shows no toast when the action of %s succeeds', async (_, renderBlock) => {
			renderBlock(jest.fn().mockResolvedValue(undefined));

			await act(() => fireEvent.press(screen.getByText('Refresh')));

			expect(toastMessages(emit)).toEqual([]);
		});
	});
});
