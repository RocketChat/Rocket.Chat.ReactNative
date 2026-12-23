import { renderHook, waitFor } from '@testing-library/react-native';

import { type IUserChannel } from '~/definitions/IMessage';
import { getDiscussionChannels } from '~/lib/database/services/Discussion';
import { useDiscussionChannels } from '../useDiscussionChannels';

jest.mock('~/lib/database/services/Discussion', () => ({ getDiscussionChannels: jest.fn() }));

const FIRST_NAME = 'oBQqALQgLGiATgdHp';
const SECOND_NAME = 'xK7mPqR2tYwZa9BcD';
const text = `#${FIRST_NAME} #${SECOND_NAME}`;
const storedFirst: IUserChannel = { _id: 'd1', name: FIRST_NAME, fname: 'Old plan' };
const storedSecond: IUserChannel = { _id: 'd2', name: SECOND_NAME, fname: 'Budget' };
const confirmedFirst: IUserChannel = { _id: 'd1', name: FIRST_NAME, fname: 'New plan' };

const renderChannels = (initialChannels?: IUserChannel[]) =>
	renderHook(({ channels }: { channels?: IUserChannel[] }) => useDiscussionChannels({ text, channels }), {
		initialProps: { channels: initialChannels }
	});

beforeEach(() => {
	jest.mocked(getDiscussionChannels).mockResolvedValue([storedFirst, storedSecond]);
});

it('uses the name the server confirms over the one stored earlier, and keeps stored names for the rest', async () => {
	const { result, rerender } = renderChannels();
	await waitFor(() => expect(result.current).toEqual([storedFirst, storedSecond]));

	rerender({ channels: [confirmedFirst] });

	expect(result.current).toEqual([storedSecond, confirmedFirst]);
	await waitFor(() => expect(getDiscussionChannels).toHaveBeenLastCalledWith([SECOND_NAME], undefined));
	expect(result.current).toEqual([storedSecond, confirmedFirst]);
});

it.each([undefined, ' '])('uses the stored name when the message carries %p as the name', async fname => {
	const { result } = renderChannels([{ _id: 'd1', name: FIRST_NAME, fname }, storedSecond]);

	await waitFor(() => expect(result.current?.[0]).toEqual(storedFirst));
});
