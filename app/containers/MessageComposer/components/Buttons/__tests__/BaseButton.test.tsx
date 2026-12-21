import { sendButtonColors } from '../BaseButton';
import { themes } from '~/lib/constants/colors';

let mockHasLiquidGlass = false;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperties(
		{ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') },
		{ hasLiquidGlass: { get: () => mockHasLiquidGlass, configurable: true } }
	)
);

const colors = themes.light;

describe('sendButtonColors', () => {
	it('keeps the bare icon color without Liquid Glass', () => {
		mockHasLiquidGlass = false;
		expect(sendButtonColors(colors, colors.strokeHighlight)).toEqual({ color: colors.strokeHighlight });
	});

	it('puts a white icon on an accent circle with Liquid Glass, whatever the bare color', () => {
		mockHasLiquidGlass = true;
		const filled = { color: colors.fontWhite, backgroundColor: colors.buttonBackgroundPrimaryDefault };
		expect(sendButtonColors(colors, colors.strokeHighlight)).toEqual(filled);
		expect(sendButtonColors(colors, colors.buttonBackgroundPrimaryDefault)).toEqual(filled);
	});
});
