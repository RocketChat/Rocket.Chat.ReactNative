#!/usr/bin/env bash
set -uo pipefail

SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
OUTPUT="$("$SKILL_DIR/check.sh")"
echo "$OUTPUT"

EXPECTED="FAIL    model of the current code: breaks TypedTextNeverLost
FAIL    real code: TypedTextNeverLost in ShareView: a failed upload keeps the quote for Try again, or gives it back to the Room
FAIL    real code: TypedTextNeverLost: Try again after a failed upload sends the text and quote, or the composer has them"
FAILURES="$(grep -E '^(FAIL|ERROR|DRIFT|STALE|MISSED|TIMEOUT)' <<<"$OUTPUT" | sed 's/ (see .*//' | LC_ALL=C sort)"

if [ "$FAILURES" != "$EXPECTED" ]; then
	echo "UNEXPECTED: only the lost caption and quote after a failed upload may fail"
	diff <(echo "$EXPECTED") <(echo "$FAILURES")
	exit 1
fi
if ! grep -q '^CONFORMS' <<<"$OUTPUT"; then
	exit 1
fi
echo "OPEN    the caption and quote of a failed upload are still lost; nothing else fails"
