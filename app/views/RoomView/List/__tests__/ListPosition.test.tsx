import { render, screen } from '@testing-library/react-native';

import { MessageTypeLoad } from '~/lib/constants/messageTypeLoad';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { RoomTopInsetContext } from '../../stores/RoomTopInsetContext';
import List from '../components/List';

let mockComposerOverlap = 0;
jest.mock('@legendapp/list/reanimated', () => ({ AnimatedLegendList: require('react-native').View }));
jest.mock('~/containers/MessageComposer/ComposerStore', () => ({
	useIsAutocompleteVisible: () => false,
	useFloatingComposerOverlap: () => mockComposerOverlap,
	useComposerSharing: () => false
}));
jest.mock('~/containers/Separator/FloatingDateSeparator', () => () => null);
jest.mock('../components/NavBottomFAB', () => () => null);

const renderWindow = (isAnchored: boolean, messages: TAnyMessageModel[]) => (
	<List
		listRef={{ current: null }}
		data={messages}
		dataKey={isAnchored ? 1 : 2}
		initialMessageId={isAnchored ? '30' : undefined}
		extraData={null}
		renderItem={() => null}
		onStartReached={jest.fn()}
		onDragStart={jest.fn()}
		jumpToBottom={jest.fn()}
		isAnchored={isAnchored}
		isJumpScrolling={() => false}
	/>
);

it('centers the search result in a new history window and only follows the end in the live room', () => {
	const messages = Array.from({ length: 50 }, (_, index) => ({ id: String(index + 5) })) as TAnyMessageModel[];
	const { rerender } = render(
		<RoomTopInsetContext.Provider value={0}>{renderWindow(true, messages)}</RoomTopInsetContext.Provider>
	);
	const list = () => screen.getByTestId('room-view-messages');
	expect(list()).toHaveProp('initialScrollIndex', { index: 25, viewPosition: 0.5, viewOffset: 0 });
	expect(list()).toHaveProp('initialScrollAtEnd', false);
	expect(list()).toHaveProp('maintainScrollAtEnd', false);
	rerender(<RoomTopInsetContext.Provider value={117}>{renderWindow(true, messages)}</RoomTopInsetContext.Provider>);
	expect(list()).toHaveProp('initialScrollIndex', { index: 25, viewPosition: 0.5, viewOffset: 58.5 });
	rerender(<RoomTopInsetContext.Provider value={0}>{renderWindow(false, messages)}</RoomTopInsetContext.Provider>);
	expect(list()).not.toHaveProp('initialScrollIndex');
	expect(list()).toHaveProp('initialScrollAtEnd', true);
	expect(list()).toHaveProp('maintainScrollAtEnd', {
		on: { dataChange: true, footerLayout: false, itemLayout: true, layout: false }
	});
});

it('centers the search result between the top inset and the floating composer', () => {
	mockComposerOverlap = 217;
	const messages = Array.from({ length: 50 }, (_, index) => ({ id: String(index + 5) })) as TAnyMessageModel[];
	render(<RoomTopInsetContext.Provider value={117}>{renderWindow(true, messages)}</RoomTopInsetContext.Provider>);

	expect(screen.getByTestId('room-view-messages')).toHaveProp('initialScrollIndex', {
		index: 25,
		viewPosition: 0.5,
		viewOffset: -50
	});
	mockComposerOverlap = 0;
});

it('keeps the history edge from overscrolling while older messages are available', () => {
	const loaderWindow = [{ id: 'older-loader', t: MessageTypeLoad.MORE }, { id: 'first-message' }] as TAnyMessageModel[];
	const fullWindow = Array.from({ length: 50 }, (_, index) => ({ id: String(index) })) as TAnyMessageModel[];
	const { rerender } = render(renderWindow(false, loaderWindow));

	expect(screen.getByTestId('room-view-messages')).toHaveProp('bounces', false);
	rerender(renderWindow(false, fullWindow));
	expect(screen.getByTestId('room-view-messages')).toHaveProp('bounces', false);
});

it('allows interactive keyboard dismissal in a short window with no older history', () => {
	const messages = [{ id: 'only-message' }] as TAnyMessageModel[];
	render(renderWindow(false, messages));

	expect(screen.getByTestId('room-view-messages')).toHaveProp('bounces', true);
	expect(screen.getByTestId('room-view-messages')).toHaveProp('keyboardDismissMode', 'interactive');
});
