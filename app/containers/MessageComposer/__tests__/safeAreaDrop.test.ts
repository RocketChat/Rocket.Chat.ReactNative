import { currentSafeAreaDrop, restingSafeAreaDrop } from '../constants';

const HOME_INDICATOR_INSET = 34;

describe('glass composer safe area drop', () => {
	it('lowers the resting card to the native bottom toolbar line on home indicator phones', () => {
		expect(HOME_INDICATOR_INSET + 8 - restingSafeAreaDrop(HOME_INDICATOR_INSET)).toBe(28);
	});

	it('never lowers the card below the screen edge when there is no home indicator', () => {
		expect(restingSafeAreaDrop(0)).toBe(0);
	});

	it('gives the drop back as the keyboard rises past the safe area', () => {
		const drop = restingSafeAreaDrop(HOME_INDICATOR_INSET);
		expect(currentSafeAreaDrop(drop, HOME_INDICATOR_INSET, HOME_INDICATOR_INSET)).toBe(14);
		expect(currentSafeAreaDrop(drop, HOME_INDICATOR_INSET + 10, HOME_INDICATOR_INSET)).toBe(4);
		expect(currentSafeAreaDrop(drop, 336, HOME_INDICATOR_INSET)).toBe(0);
	});
});
