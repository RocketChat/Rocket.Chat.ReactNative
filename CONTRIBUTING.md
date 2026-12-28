# Contributing Guidelines 

Great to have you here! Here are a few ways you can help make this project better!

## Setting up a development environment

Refer to [React Native environment setup](https://reactnative.dev/docs/set-up-your-environment) to make sure everything is up and running.

*Note: you'll need a MacOS to run iOS apps*
*Note: We don't support Expo managed flow*

### How to run

Node version: 26.15.1, pinned in `package.json#volta`. Node 22.24.0+, 24.24.0+ and 26.15.1+ also work (`package.json#engines`); older releases miss the December 2026 security fixes.

This project uses pnpm (pinned via `package.json#packageManager`). On a fresh machine, install and enable corepack once so the right pnpm version is picked up (Node 25 and later no longer bundle it):

```sh
npm install -g corepack
corepack enable
```

If `npm install -g corepack` fails with `EEXIST`, a global Yarn or pnpm install owns those binaries: run `npm uninstall -g yarn pnpm` first.

Clone repository and install dependencies:
```sh
git clone git@github.com:RocketChat/Rocket.Chat.ReactNative.git
cd Rocket.Chat.ReactNative
pnpm install
```

Run the app:
```sh
pnpm pod-install
pnpm ios
```

or

```sh
pnpm android
```

At this point, the app should be running on the simulator or on your device!

*Note: npm and yarn won't work on this project*

## Issues needing help

Didn't find a bug or want a new feature not already reported? Check out the [help wanted](https://github.com/RocketChat/Rocket.Chat.ReactNative/issues?q=is%3Aissue+is%3Aopen+label%3A%22%F0%9F%91%8B+help+wanted%22) or the [good first issue](https://github.com/RocketChat/Rocket.Chat.ReactNative/issues?q=is%3Aissue+is%3Aopen+label%3A%22%F0%9F%8D%AD+good+first+issue%22) labels.

Can't help coding? Triaging issues is a **great** way of helping.

## Code style

We use [Oxlint](https://oxc.rs/docs/guide/usage/linter) to enforce code style and best practices. We have a pre-commit hook enforcing commits to follow our lint rules.

To check for lint issues on your code, run this on your terminal:

```sh
pnpm lint
```

## Code formatting

We use [Oxfmt](https://oxc.rs/docs/guide/usage/formatter) to format the code style in our project. We have a pre-commit hook enforcing commits to follow our style guides.

To fix your code formatting issues, run this on your terminal:

```sh
pnpm exec oxfmt
```

[Check this link](https://oxc.rs/docs/guide/usage/formatter/editors.html) to see how to integrate Oxfmt with your preferred code editor, and run Oxfmt when you save a file for example.

## Tests

It's always important to ensure everything is working properly and that's why tests are great. We have unit and e2e tests on this project.

### Unit tests

We use [Jest](https://jestjs.io/) for unit tests and [Storybook](https://storybook.js.org/) to develop UI components.

#### Storybook

Storybook is a tool for developing UI Components in isolation.

To open the Storybook, run `pnpm storybook:start`, and then use `pnpm android` or `pnpm ios` to launch it on your desired platform.

You'll see some tests like this:

<img src="https://user-images.githubusercontent.com/804994/89677725-56393200-d8c4-11ea-84b0-213be1d24e98.png" width="350" />

#### Jest

We use Jest for our unit tests. We have a pre-commit hook enforcing preventing commits that breaks any test.

To check for test issues on your code, run this on your terminal:

```sh
pnpm test
```

### Pull request

As soon as your changes are ready, you can open a Pull Request.

Refer to [Pull request's tags](https://developer.rocket.chat/docs/pull-requests-tags) to write a good PR title.

Open your PR as draft before asking for review. Your PR is automatically inspected by various tools, check their response and try to improve your code accordingly. Requests that fail to build or have wrong coding style won't be merged.