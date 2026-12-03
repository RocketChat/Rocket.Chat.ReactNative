#!/bin/sh
set -eu

SKILL_DIR=$(cd "${SKILL_DIR:-$(dirname "$0")}" && pwd)
REPO_ROOT=$(pwd)
COPY=$(mktemp -d)
mkdir -p "$COPY/modules/message-parser"
rsync -a --exclude target "$REPO_ROOT/modules/message-parser/rust" "$REPO_ROOT/modules/message-parser/cpp" "$COPY/modules/message-parser/"
mkdir -p "$COPY/modules/message-parser/rust/target"
if [ -d "$REPO_ROOT/modules/message-parser/rust/target/miri" ]; then
  cp -c -R "$REPO_ROOT/modules/message-parser/rust/target/miri" "$COPY/modules/message-parser/rust/target/miri"
fi

survivors=0

run_mutant() {
  name=$1 file=$2 from=$3 to=$4
  target="$COPY/modules/message-parser/$file"
  cp "$target" "$target.original"
  FROM=$from TO=$to perl -0pi -e 's/\Q$ENV{FROM}\E/$ENV{TO}/ or die "mutant $ENV{FROM} did not apply\n"' "$target"
  if (cd "$COPY" && SKILL_DIR="$SKILL_DIR" C_ABI_CASES=8 sh "$SKILL_DIR/check.sh" >"$COPY/$name.log" 2>&1); then
    echo "SURVIVED: $name"
    survivors=$((survivors + 1))
  elif reason=$(grep -m1 -oE 'Undefined Behavior|memory leaked|double-free|heap-buffer-overflow|[1-9][0-9]* leaks? for [0-9]+ total leaked bytes|FAIL: .*' "$COPY/$name.log"); then
    echo "caught:   $name at $(grep "^== [0-9]" "$COPY/$name.log" | tail -1 | cut -c4-24) ($reason)"
  else
    echo "BROKEN:   $name failed without a verifier finding; see $COPY/$name.log"
    survivors=$((survivors + 1))
  fi
  mv "$target.original" "$target"
  touch "$target"
}

run_mutant rust-free-wrong-length rust/src/lib.rs "output.bytes,
        output.length," "output.bytes,
        output.length / 2,"
run_mutant rust-free-skipped rust/src/lib.rs "drop(Box::from_raw(" "std::mem::forget(Box::from_raw("
run_mutant cpp-double-free cpp/MessageParserFfi.cpp "~OwnedOutput() { rocketchat_message_parser_free(output_); }" "~OwnedOutput() { rocketchat_message_parser_free(output_); rocketchat_message_parser_free(output_); }"
run_mutant cpp-free-skipped cpp/MessageParserFfi.cpp "~OwnedOutput() { rocketchat_message_parser_free(output_); }" "~OwnedOutput() {}"
run_mutant cpp-read-past-end cpp/MessageParserFfi.cpp "output_.length);" "output_.length + 1);"

[ "$survivors" -eq 0 ] && echo "verify-message-parser-ffi mutants: all caught"
exit "$survivors"
