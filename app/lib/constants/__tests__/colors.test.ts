import { colors, darkThemes, isLightTheme, lightThemes } from '../colors';

describe('theme palettes', () => {
	it('maps T3 Code canvas and primary controls to their native colors', () => {
		expect(colors['t3-code-light']).toMatchObject({ surfaceRoom: '#FCFCFC', buttonBackgroundPrimaryDefault: '#1B4ED8' });
		expect(colors['t3-code-dark']).toMatchObject({ surfaceRoom: '#0A0A0A', buttonBackgroundPrimaryDefault: '#346BF1' });
	});

	it('keeps black as a dark option and offers both appearances of each T3 theme', () => {
		expect(darkThemes).toContainEqual({ id: 'black', name: 'Black' });
		for (const id of ['t3-code', 't3-chat', 'grove', 'ocean', 'ember', 'iris']) {
			expect(lightThemes).toContainEqual(expect.objectContaining({ id: `${id}-light` }));
			expect(darkThemes).toContainEqual(expect.objectContaining({ id: `${id}-dark` }));
		}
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
