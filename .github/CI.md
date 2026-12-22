# CI workflows

Maps which event triggers which workflow.

## Entrypoints

| Workflow | Trigger | What runs |
|---|---|---|
| [build-pr.yml](workflows/build-pr.yml) | `pull_request` (all branches) | Lint + tests, PR changelog, Android + iOS store builds (gated), E2E build + `e2e` runner shards on both platforms (gated; `e2e-shards` narrows to the sniffler-impacted shards, or skips the stage on a confident-zero diff) |
| [build-develop.yml](workflows/build-develop.yml) | `push: develop` | Lint + tests, release changelog, Android + iOS store builds, seeds Android AVD + SDK caches for E2E shards, seeds E2E native builds when the native fingerprint is new |
| [prettier.yml](workflows/prettier.yml) | `push: * except master, develop, single-server` (main repo) | Auto-formats with Oxfmt + Oxlint and commits any fixes back to the branch |
| [organize_translations.yml](workflows/organize_translations.yml) | `push` touching `app/i18n/locales/**.json` | Sorts JSON keys and commits the result |

## Manual gates

| Environment | Workflow / job | Fires when |
|---|---|---|
| `android_build` | [build-android.yml](workflows/build-android.yml) — `build-hold` | Called with `trigger == pr` (i.e. from `build-pr.yml`) |
| `upload_android` | [build-android.yml](workflows/build-android.yml) — `upload-hold` | Called with `trigger == pr`, after the Android build completes |
| `ios_build` | [build-ios.yml](workflows/build-ios.yml) — `build-hold` | Called with `trigger == pr` (i.e. from `build-pr.yml`) |
| `external_users_ios` | [build-ios.yml](workflows/build-ios.yml) — `distribute-external-hold` | Called with `trigger == pr`, after Distribute makes the build available to internal testers |
| `approve_e2e_testing` | [build-pr.yml](workflows/build-pr.yml) — `e2e-hold` | A `pull_request` run whose diff impacts at least one e2e test (`e2e-shards` sets `should_run == true`). A confident-zero diff skips the whole e2e stage, so no approval fires. |

## Store build testers

| Trigger | iOS (TestFlight) | Android (Play Store) |
|---|---|---|
| `pr` | Approving `ios_build` builds, uploads and makes the build available to internal testers. Approving `external_users_ios` then sends the same build to the "External Testers" group. If another build of the same version is in beta review, that job fails; re-run it once the review ends. A later develop build expires a PR build still in beta review, for internal testers too. | Approving `android_build` builds and sends the build to Internal Sharing. Approving `upload_android` then uploads to the open testing track, which reaches external testers. The PR build replaces develop's open testing release until the next develop upload. If develop uploaded a newer build before the approval, Play rejects the PR upload and the PR needs a new build. |
| `develop` | Every build goes to internal testers, then to the "External Testers" group, with no gate. A re-run that doesn't repeat `Upload` doesn't expire a build of the same version still in beta review, so the external job fails until that review ends. | Every build goes to the open testing track, with no gate. If a newer PR build reached the track first, Play rejects the develop upload. |

A newer push cancels the older run on the same branch at whatever step it has reached, so its build may never reach testers. The newer run sends its own.

## Re-running

- A `pull_request` run starts lint + tests, the PR changelog and e2e shard selection on its own. Store builds and e2e wait behind the gates above, and a new run needs each approval again.
- `gh run rerun` refuses a run that is still in progress, and a run waiting on a gate stays in progress. Cancel it first (`gh run cancel <id>`), then re-run it. Once a run has finished, `gh run rerun <id> --failed` re-runs only the failed jobs.
- A new run that stays queued with no jobs is blocked by an older run on the same branch still waiting on an approval, which holds the concurrency group. `gh run cancel` doesn't release it; `gh api -X POST repos/RocketChat/Rocket.Chat.ReactNative/actions/runs/<old-run-id>/force-cancel` does.
- `build-develop.yml` has no gates: re-running the run for the latest develop commit rebuilds and uploads store builds. Re-running an older one fails before sending anything to the stores. It doesn't cancel a newer run in progress, but it replaces a newer run that is still queued; re-run that one. To compare against develop, read its past runs (`gh run list --workflow build-develop.yml`) instead of starting new ones.
- `android_build`, `upload_android`, `ios_build` and `external_users_ios` sit in the called workflows ([build-android.yml](workflows/build-android.yml), [build-ios.yml](workflows/build-ios.yml)), so searching `build-pr.yml` for `environment:` finds only `approve_e2e_testing`. The Manual gates table lists all five.

## E2E secrets

The shard jobs in [e2e-android.yml](workflows/e2e-android.yml) and [e2e-ios.yml](workflows/e2e-ios.yml) read two repository secrets:

| Secret | Used for |
|---|---|
| `E2E_ACCOUNT` | Base64 of the e2e account definition; [e2e-account](actions/e2e-account/action.yml) turns it into masked `E2E_*` credential env vars |
| `CLAUDE_CODE_OAUTH_TOKEN` | Claude subscription token for the agent steps; exposed only to the run step |

## Appduct in E2E builds

The E2E build workflows set `APPDUCT_ENABLED=1`, which links Appduct into their Release builds and loads the app's Appduct tools, so e2e tests can do setup, such as opening rooms, through those tools instead of the UI. They also set `RUNNING_E2E_TESTS=true`, which turns on the app's e2e test behaviour. Never set either in a workflow whose build can ship. The E2E APK is signed with a keystore generated for the run, so it can't install over a store build, and its artifact is kept for two days.

## E2E native build cache

The E2E build workflows hash each platform's native inputs with `@expo/fingerprint` (configured in `fingerprint.config.js`). When a native build is cached under that fingerprint, the job rebuilds only the JS bundle and swaps it into the cached APK or simulator app. Otherwise it does a full native build and caches it. Each autolinked native module counts by the contents of its files, not its `package.json` version, so a module installed from a new git commit or a local path rebuilds even when its version stays the same. Patches count for both platforms unless every file they touch belongs to the other one. Android's fingerprint also hashes the images and sounds under `app/`, because they are compiled into the APK's resources; if a dependency's images differ from the cached build's, Android falls back to a full build.
