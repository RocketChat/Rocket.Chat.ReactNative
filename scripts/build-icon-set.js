const path = require('path');

const {
	buildAllFonts,
	buildAllSymbols,
	createOraLogger,
	linkBare,
	linkBareSymbols,
	loadNanoIconsConfig
} = require('react-native-nano-icons/cli');

const APP_ROOT = path.join(__dirname, '..');

const buildIconSet = async () => {
	const logger = await createOraLogger('normal');
	const { iconSets, symbolSets } = loadNanoIconsConfig(APP_ROOT);

	const fonts = await buildAllFonts(iconSets, APP_ROOT, { logger });
	await linkBare(APP_ROOT, fonts, logger, iconSets.length);

	const symbols = await buildAllSymbols(symbolSets, APP_ROOT, { logger });
	await linkBareSymbols(APP_ROOT, symbols, logger);
};

buildIconSet().catch(error => {
	console.error(error);
	process.exit(1);
});
