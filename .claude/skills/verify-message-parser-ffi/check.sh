#!/bin/sh
set -eu

SKILL_DIR=${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}
REPO_ROOT=$(pwd)
CRATE="$REPO_ROOT/modules/message-parser/rust"
CPP="$REPO_ROOT/modules/message-parser/cpp"
NIGHTLY=nightly-2026-11-20
WORK=$(mktemp -d)

echo "== 1/3 Miri: Rust side of the C ABI (unit + property tests)"
(cd "$CRATE" && MIRIFLAGS=-Zmiri-disable-isolation C_ABI_CASES=${C_ABI_CASES:-40} cargo "+$NIGHTLY" miri test --locked --quiet \
  --lib --test c_abi -- --skip parses_the_deepest_spoiler_emoticon_chain_on_its_own_stack)

echo "== host staticlib"
(cd "$CRATE" && cargo build --release --locked --quiet --target-dir "$CRATE/target/verify")
LIB="$CRATE/target/verify/release/librocketchat_message_parser_ffi.a"

echo "== 2/3 AddressSanitizer: C++ wrapper (use-after-free, double free, overflow)"
clang++ -std=c++20 -g -O1 -fsanitize=address,undefined -fno-omit-frame-pointer -fno-sanitize-recover=all \
  -I"$CPP" "$CPP/MessageParserFfi.cpp" "$SKILL_DIR/ffi_harness.cpp" "$LIB" \
  -framework CoreFoundation -o "$WORK/harness-asan"
ASAN_OPTIONS=detect_container_overflow=1:abort_on_error=0 "$WORK/harness-asan"

echo "== 3/3 leaks: every Rust-owned output is freed"
clang++ -std=c++20 -g -O1 -I"$CPP" "$CPP/MessageParserFfi.cpp" "$SKILL_DIR/ffi_harness.cpp" "$LIB" \
  -framework CoreFoundation -o "$WORK/harness"
MallocStackLogging=1 leaks --quiet --atExit -- "$WORK/harness"

echo "verify-message-parser-ffi: pass"
