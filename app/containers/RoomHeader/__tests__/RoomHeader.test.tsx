import { render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { mockedStore } from '~/reducers/mockedStore';
import RoomHeader from '../RoomHeader';

it('names the discussion a thread title mentions without treating its name as markdown', () => {
	render(
		<Provider store={mockedStore}>
			<RoomHeader
				tmid='thread-1'
				title='see #oBQqALQgLGiATgdHp'
				titleChannels={[{ _id: 'd1', name: 'oBQqALQgLGiATgdHp', fname: 'release_plan_v2' }]}
				parentTitle='general'
				type='c'
				width={400}
				height={800}
				usersTyping={[]}
				onPress={jest.fn()}
			/>
		</Provider>
	);

	expect(screen.getByText('see #release_plan_v2')).toBeTruthy();
	expect(screen.getByLabelText(/see #release_plan_v2 general/)).toBeTruthy();
});
