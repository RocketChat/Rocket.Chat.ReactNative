# Icons

Icons are generated using IcoMoon and `@expo/vector-icons` https://docs.expo.dev/guides/icons/#createiconsetfromicomoon

## TypeScript

After updating `selection.json`, regenerate the icon map and commit `mappedIcons.ts` with the updated selection.

```sh
pnpm build-icon-set
```

TypeScript uses the keys in `mappedIcons.ts` to suggest valid icon names and flag unknown ones.
