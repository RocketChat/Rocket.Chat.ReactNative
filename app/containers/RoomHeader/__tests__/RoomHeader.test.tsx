import { render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { getDiscussionChannels } from '~/lib/database/services/Discussion';
import { mockedStore } from '~/reducers/mockedStore';
import RoomHeader from '../RoomHeader';

jest.mock('~/lib/database/services/Discussion', () => ({ getDiscussionChannels: jest.fn() }));

it('names the discussion a thread title mentions without treating its name as markdown', async () => {
	jest.mocked(getDiscussionChannels).mockResolvedValue([{ _id: 'd1', name: 'oBQqALQgLGiATgdHp', fname: 'release_plan_v2' }]);
	render(
		<Provider store={mockedStore}>
			<RoomHeader
				tmid='thread-1'
				title='see #oBQqALQgLGiATgdHp'
				parentTitle='general'
				type='c'
				width={400}
				height={800}
				usersTyping={[]}
				onPress={jest.fn()}
			/>
		</Provider>
	);

	expect(await screen.findByText('see #release_plan_v2')).toBeTruthy();
	expect(screen.getByLabelText(/see #release_plan_v2 general/)).toBeTruthy();
	expect(getDiscussionChannels).toHaveBeenCalledWith(['oBQqALQgLGiATgdHp'], 'thread-1');
});

it('does not look up discussions for a room title', () => {
	jest.mocked(getDiscussionChannels).mockClear();
	render(
		<Provider store={mockedStore}>
			<RoomHeader title='#oBQqALQgLGiATgdHp' type='c' width={400} height={800} usersTyping={[]} onPress={jest.fn()} />
		</Provider>
	);

	expect(screen.getByText('#oBQqALQgLGiATgdHp')).toBeTruthy();
	expect(getDiscussionChannels).not.toHaveBeenCalled();
});
