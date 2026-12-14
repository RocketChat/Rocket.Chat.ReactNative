import { render, screen } from '@testing-library/react-native';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { RoomTopInsetContext } from '../../stores/RoomTopInsetContext';
import List from '../components/List';

jest.mock('@legendapp/list/reanimated', () => ({ AnimatedLegendList: require('react-native').View }));
jest.mock('~/containers/MessageComposer/ComposerStore', () => ({ useIsAutocompleteVisible: () => false }));
jest.mock('~/containers/Separator/FloatingDateSeparator', () => () => null);
jest.mock('../components/NavBottomFAB', () => () => null);

it('centers the search result in a new history window and only follows the end in the live room', () => {
	const messages = Array.from({ length: 50 }, (_, index) => ({ id: String(index + 5) })) as TAnyMessageModel[];
	const renderWindow = (isAnchored: boolean) => (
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
	const { rerender } = render(<RoomTopInsetContext.Provider value={0}>{renderWindow(true)}</RoomTopInsetContext.Provider>);
	const list = () => screen.getByTestId('room-view-messages');
	expect(list()).toHaveProp('initialScrollIndex', { index: 25, viewPosition: 0.5 });
	expect(list()).toHaveProp('initialScrollAtEnd', false);
	expect(list()).toHaveProp('maintainScrollAtEnd', false);
	rerender(<RoomTopInsetContext.Provider value={117}>{renderWindow(true)}</RoomTopInsetContext.Provider>);
	expect(list()).toHaveProp('initialScrollIndex', { index: 25, viewPosition: 0.5, viewOffset: 58.5 });
	rerender(<RoomTopInsetContext.Provider value={0}>{renderWindow(false)}</RoomTopInsetContext.Provider>);
	expect(list()).not.toHaveProp('initialScrollIndex');
	expect(list()).toHaveProp('initialScrollAtEnd', true);
	expect(list()).toHaveProp('maintainScrollAtEnd', {
		on: { dataChange: true, footerLayout: true, itemLayout: true, layout: false }
	});
});
