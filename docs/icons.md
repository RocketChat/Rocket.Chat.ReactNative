# Icons

Icons are rendered with [react-native-nano-icons](https://github.com/software-mansion-labs/react-native-nano-icons), which builds an icon font from the SVGs in `assets/icons/custom/`.
The SVGs come from the [Iconography Figma file](https://www.figma.com/design/W1fsDedouj59h65GBTkyvj/Iconography?node-id=110-41&p=f&m=dev). The file name is the icon name.

## Adding or changing an icon

1. Export the icon from Figma as a single-color SVG into `assets/icons/custom/<icon-name>.svg`.
2. Regenerate the font and the iOS header symbols, and link them into the native projects:

```sh
pnpm build-icon-set
```

3. Commit the SVG together with the generated changes:
   - `app/containers/CustomIcon/nanoicons/`: `icons.ttf` and `icons.glyphmap.json`
   - `android/app/src/main/assets/fonts/icons-<hash>.ttf`
   - `ios/nanoicons-fonts/icons.ttf`, `ios/NanoIconsSymbols.xcassets/`, and the font entries in `ios/RocketChatRN/Info.plist` and `ios/RocketChat.xcodeproj/project.pbxproj`
4. Rebuild the native app (run `pnpm pod-install` first on iOS).

`TIconsName` is typed from the glyph map, so TypeScript autocompletes existing icons and flags unknown ones.

## What the build produces

`scripts/build-icon-set.js` runs the nano-icons build and link steps from `.nanoicons.json`:

- **Icon font** (`icons.ttf`): every `CustomIcon` on both platforms.
- **iOS symbols** (`ios/NanoIconsSymbols.xcassets/nano.<icon-name>.symbolset`): icons in iOS 26 native header bars, which can't render a React component. `headerIcon('<icon-name>')` refers to them.

Intermediate symbol output goes to `node_modules/.cache/nanoicons/` and is not committed. Android has no native-symbol consumer, so the script doesn't generate Android drawables.
