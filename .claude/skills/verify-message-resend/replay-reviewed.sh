#!/usr/bin/env bash
set -uo pipefail

SKILL_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"

FINDINGS=(
	"6677cf7918 order-keys-restart order-long-send dead-connection rate-limit-resend room-decrypted room-removed logout-queue"
	"3859a53d1f silent-send logout-next-user deleted-room-copy delete-during-encryption"
	"3f42a2a8be logout-closed-connection late-answer delete-during-request resend-offline"
)

echo "Tool output: $WORK"

replay() {
	local commit="$1" slug="$2" tree="$3"
	local report="$WORK/$commit-$slug.json"
	(cd "$tree" && VERIFY_JEST_CACHE="$WORK/cache-$commit" node_modules/.bin/jest -c .claude/skills/verify-message-resend/harness/jest.config.js --ci -t "$slug:" --json --outputFile="$report" >"$WORK/$commit-$slug.log" 2>&1)
	node -e '
		const [report, commit, slug] = process.argv.slice(1);
		const tests = require(report).testResults.flatMap(file => file.assertionResults).filter(({ title }) => title.startsWith(`${slug}: `));
		const messages = tests.flatMap(({ failureMessages }) => failureMessages).join("\n").replace(/\u001b\[[0-9;]*m/g, "");
		const isReproduced = tests.length === 1 && tests[0].status === "failed" && messages.includes("expect(received)");
		const received = messages.split("\n").filter(line => /^\s*(Received|[-+] )/.test(line)).map(line => line.trim()).join(" ");
		console.log(`${isReproduced ? "REPRODUCED" : "NOT REPRODUCED"} ${commit} ${tests[0]?.title ?? slug}${isReproduced ? ` | ${received}` : ""}`);
		process.exit(isReproduced ? 0 : 1);
	' "$report" "$commit" "$slug"
}

replay_commit() {
	local commit="$1" tree="$WORK/$1"
	shift
	if ! git -C "$REPO_ROOT" cat-file -e "$commit^{commit}" 2>/dev/null; then
		echo "MISSING $commit is not in this clone: fetch it to replay $*"
		return 1
	fi
	mkdir -p "$tree/.claude/skills"
	git -C "$REPO_ROOT" archive "$commit" app config __mocks__ assets app.json babel.config.js jest.config.js jest.setup.js package.json tsconfig.json | tar -x -C "$tree"
	ln -s "$REPO_ROOT/node_modules" "$tree/node_modules"
	cp -R "$SKILL_DIR" "$tree/.claude/skills/"
	local slug failed=0
	for slug in "$@"; do
		replay "$commit" "$slug" "$tree" || failed=1
	done
	return $failed
}

PIDS=()
for finding in "${FINDINGS[@]}"; do
	read -r -a parts <<<"$finding"
	replay_commit "${parts[@]}" &
	PIDS+=($!)
done

FAILED=0
for job in "${PIDS[@]}"; do
	wait "$job" || FAILED=1
done
exit $FAILED
