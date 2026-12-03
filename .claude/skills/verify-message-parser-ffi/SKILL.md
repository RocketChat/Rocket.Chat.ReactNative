---
name: verify-message-parser-ffi
description: Verify the native message parser's memory boundary (Rust C ABI in modules/message-parser/rust and its C++ wrapper MessageParserFfi.cpp) with Miri, AddressSanitizer and macOS leaks. Use before committing any change to the parser crate, its C header, or the C++ wrapper.
metadata:
  covers:
    - modules/message-parser/rust/src/**
    - modules/message-parser/rust/tests/**
    - modules/message-parser/rust/Cargo.toml
    - modules/message-parser/rust/Cargo.lock
    - modules/message-parser/cpp/MessageParserFfi.cpp
    - modules/message-parser/cpp/MessageParserFfi.hpp
    - modules/message-parser/cpp/rocketchat_message_parser_ffi.h
  check: $SKILL_DIR/check.sh
---

# Verify the message parser FFI boundary

## The property

Every parse result that Rust hands to C++ is read only inside its bounds and freed exactly once, for any input bytes and any options string.

Harm if broken: a message with the wrong bytes crashes the app or corrupts its heap (double free, read past the end), or every parsed message leaks its JSON.

## What runs

`check.sh`, from the repo root, about 40 seconds:

1. **Miri** (`cargo +nightly-2026-11-20 miri test`, isolation disabled because the parser reads the real-time clock) over the crate's unit tests in `rust/src/lib.rs` and the property test `rust/tests/c_abi.rs`. The property test sends `C_ABI_CASES` (default 16) seeded random inputs built from markdown fragments and invalid UTF-8 through `rocketchat_message_parser_parse`, once with one of four valid option strings and once with one of three invalid ones, and frees each result with `rocketchat_message_parser_free`. Miri reports any undefined behaviour (wrong-size free, out-of-bounds read, use after free) and any leaked allocation.
2. **AddressSanitizer + UBSan** on `cpp/MessageParserFfi.cpp` linked against the host build of the static library, driven by `ffi_harness.cpp`: one round of valid text, empty input, invalid UTF-8, an embedded NUL, unknown options and empty options, plus the 2,000-deep `||:)` chain. Catches double free and reads past the end in `OwnedOutput`.
3. **macOS `leaks --atExit`** on the same harness built without sanitizers. Catches an `OwnedOutput` that never frees. (LeakSanitizer does not run on macOS arm64, so this replaces it.)

Run it with `verify-gate run verify-message-parser-ffi`, or `sh .claude/skills/verify-message-parser-ffi/check.sh` with `SKILL_DIR` set.

Tool setup, once per machine: `rustup toolchain install nightly-2026-11-20 --profile minimal --component miri,rust-src`. Xcode clang and `leaks` ship with Xcode.

## Proof that it can fail

`mutants.sh`, run from the repo root with `sh .claude/skills/verify-message-parser-ffi/mutants.sh`, copies the module to a temp dir, applies one break at a time, and runs `check.sh` on the copy. Every mutant must be caught; it exits non-zero if any survives. A mutant counts as caught only when its log names one of the verifier findings below; a check that fails for any other reason (missing script, build error) prints `BROKEN` and also exits non-zero.

| Mutant                                                           | Caught by                              |
| ---------------------------------------------------------------- | -------------------------------------- |
| `rocketchat_message_parser_free` frees `output.length / 2` bytes | Miri: Undefined Behavior               |
| `rocketchat_message_parser_free` skips the free                  | Miri: memory leaked                    |
| `~OwnedOutput` frees twice                                       | AddressSanitizer: double-free          |
| `~OwnedOutput` frees nothing                                     | leaks                                  |
| `OwnedOutput::text` reads `length + 1` bytes                     | AddressSanitizer: heap-buffer-overflow |

## Reading a failure

- Miri `Undefined Behavior` or `memory leaked` with a backtrace into `rocketchat_message_parser_parse`, `MessageParserOutput::new` or `rocketchat_message_parser_free`: a real bug in `rust/src/lib.rs`. Replay it by running the named test natively, then fix the code.
- Miri `unsupported operation` (a syscall or foreign function Miri cannot run): the check, not the code. A new dependency call needs a Miri flag or a `#[cfg_attr(miri, ignore)]` on a test that only exercises that call.
- AddressSanitizer report with a stack in `MessageParserFfi.cpp`: a real bug in the wrapper.
- `FAIL: <expectation>` from the harness: the wrapper's contract changed (status, exception type or message prefix). If intended, update `ffi_harness.cpp`; otherwise fix the code.
- `leaks` reporting leaked bytes: a result is never freed.
- A failing `assert` in `tests/c_abi.rs` naming an input: the parser returned `Failed`, non-UTF-8, or a non-array for that input, or rejected a valid option set. Real behaviour change; check `parse_to_json`.

## Coverage

| Code                                                                                                                                                  | Verified by                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `rust/src/lib.rs`: `parse_to_json`, `MessageParserOutput::new`, `borrowed_bytes`, `rocketchat_message_parser_parse`, `rocketchat_message_parser_free` | Miri (step 1)                                               |
| `cpp/MessageParserFfi.cpp`: `OwnedOutput`, `parseToJson`                                                                                              | AddressSanitizer, UBSan, leaks (steps 2, 3)                 |
| `cpp/rocketchat_message_parser_ffi.h`                                                                                                                 | Compiled into steps 2 and 3 against the real static library |

Bounds and assumptions:

- Miri checks the inputs the property test generates (16 by default, up to 23 fragments each), not every input. The C++ harness checks fixed inputs.
- Miri runs the Rust code on the host interpreter, not on iOS or Android. The C++ checks run on macOS arm64 against the host static library, not the device builds.
- The upstream parser crate `rocketchat-message-parser` is exercised but not the subject: a bug inside it shows up only if it reaches the boundary.

Not covered: `cpp/HybridMessageParser.cpp` (copies the two strings into a Nitro `Promise::async` lambda and calls `parseToJson`), the Nitro generated code, the iOS and Android build scripts, and the JS wrapper `src/index.ts`.

## Sync

Last confirmed to describe the code at commit: `537aea0de0` (refactor: pick the iOS linker platform without a one-use function). The covered files are unchanged since `9fb0a539c8`.

When covered files change after that commit, run /maintain-formal-verification-skill: re-read the covered functions, update `c_abi.rs`, `ffi_harness.cpp` or the mutants to match intended changes, run `check.sh` and `mutants.sh`, and only then move the sync commit to the commit that holds the code you checked.
