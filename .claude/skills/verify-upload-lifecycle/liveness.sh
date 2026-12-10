#!/usr/bin/env bash
set -uo pipefail

skill_dir="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
cd "$skill_dir/model" && timeout 60 pnpm dlx everystate@0.4.6 -workers auto -config Liveness.cfg UploadLifecycle.tla
