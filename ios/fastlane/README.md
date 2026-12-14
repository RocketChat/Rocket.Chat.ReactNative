fastlane documentation
----

# Installation

Make sure you have the latest version of the Xcode command line tools installed:

```sh
xcode-select --install
```

For _fastlane_ installation instructions, see [Installing _fastlane_](https://docs.fastlane.tools/#installing-fastlane)

# Available Actions

## iOS

### ios beta

```sh
[bundle exec] fastlane ios beta
```

Upload a new Beta Build to Apple TestFlight without waiting for App Store Connect processing

### ios upload_symbols

```sh
[bundle exec] fastlane ios upload_symbols
```

Upload the dSYMs of the uploaded build to Crashlytics and Bugsnag

### ios distribute

```sh
[bundle exec] fastlane ios distribute
```

Wait for App Store Connect to process an uploaded build, then set its changelog and distribute it

### ios build

```sh
[bundle exec] fastlane ios build
```

Build app

----

This README.md is auto-generated and will be re-generated every time [_fastlane_](https://fastlane.tools) is run.

More information about _fastlane_ can be found on [fastlane.tools](https://fastlane.tools).

The documentation of _fastlane_ can be found on [docs.fastlane.tools](https://docs.fastlane.tools).
