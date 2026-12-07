import { type TAnyMessageModel } from '~/definitions/IMessage';
import { toListData, toListIndex } from '../listOrder';

const message = (id: string) => ({ id }) as TAnyMessageModel;

describe('listOrder', () => {
	it('puts the oldest message first and the newest last', () => {
		const newestFirst = [message('newest'), message('middle'), message('oldest')];

		expect(toListData(newestFirst).map(({ id }) => id)).toEqual(['oldest', 'middle', 'newest']);
	});

	it('leaves the window it reads from untouched', () => {
		const newestFirst = [message('newest'), message('oldest')];

		toListData(newestFirst);

		expect(newestFirst.map(({ id }) => id)).toEqual(['newest', 'oldest']);
	});

	it('maps a newest-first index to the same message in the list', () => {
		const newestFirst = [message('newest'), message('middle'), message('oldest')];
		const listData = toListData(newestFirst);

		newestFirst.forEach((item, index) => {
			expect(listData[toListIndex(index, newestFirst.length)]).toBe(item);
		});
	});
});
