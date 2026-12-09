# Sourced by check.sh and mutants.sh: runs tla-ts on <dir>/videoThumbnail.ts into <dir>/tlc.out, stopped after LIMIT seconds.
# Returns TLC's exit code, or 124 when it was stopped. The run gets its own process group so the stop reaches TLC under pnpm.

run_tlc() {
	local dir="$1" workers="${2:-auto}" deadline=$((SECONDS + ${LIMIT:-58}))
	(cd "$dir" && exec perl -e 'setpgrp(0, 0); exec @ARGV' pnpm dlx "$TLA_TS" videoThumbnail.ts -workers "$workers" >tlc.out 2>&1) &
	local pid=$!
	while kill -0 "$pid" 2>/dev/null; do
		if [ $SECONDS -ge $deadline ]; then
			kill -TERM -- "-$pid" 2>/dev/null
			sleep 2
			kill -KILL -- "-$pid" 2>/dev/null
			wait "$pid" 2>/dev/null
			return 124
		fi
		sleep 1
	done
	wait "$pid"
}
