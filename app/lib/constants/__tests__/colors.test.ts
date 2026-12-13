import { getContrast } from 'color2k';

import { colors, darkThemes, isLightTheme, lightThemes } from '../colors';

describe('theme palettes', () => {
	it('maps Cobalt canvas and primary controls to their native colors', () => {
		expect(colors['cobalt-light']).toMatchObject({ surfaceRoom: '#FCFCFC', buttonBackgroundPrimaryDefault: '#1B4ED8' });
		expect(colors['cobalt-dark']).toMatchObject({ surfaceRoom: '#0A0A0A', buttonBackgroundPrimaryDefault: '#346BF1' });
	});

	it('keeps black as a dark option and offers both appearances of each palette family', () => {
		expect(darkThemes).toContainEqual({ id: 'black', name: 'Black' });
		for (const id of ['cobalt', 'bloom', 'grove', 'ocean', 'ember', 'iris']) {
			expect(lightThemes).toContainEqual(expect.objectContaining({ id: `${id}-light` }));
			expect(darkThemes).toContainEqual(expect.objectContaining({ id: `${id}-dark` }));
		}
	});

	it.each([...lightThemes, ...darkThemes])('distinguishes grouped rows from the list background in $id', ({ id }) => {
		const { surfaceLight, surfaceTint } = colors[id];
		const base = isLightTheme(id) ? colors.light : colors.dark;
		expect(getContrast(surfaceLight, surfaceTint)).toBeGreaterThanOrEqual(getContrast(base.surfaceLight, base.surfaceTint));
	});

	it('uses a matching system bar appearance for every selectable theme', () => {
		for (const { id } of lightThemes) {
			expect(isLightTheme(id)).toBe(true);
		}
		for (const { id } of darkThemes) {
			expect(isLightTheme(id)).toBe(false);
		}
	});
});
