#!/usr/bin/env bash
exec "$(cd "$(dirname "$0")" && pwd)/check.sh" --liveness
