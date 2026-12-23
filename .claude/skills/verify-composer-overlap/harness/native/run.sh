#!/usr/bin/env bash
set -euo pipefail

ANCHOR="$1"
WORK="$2"
HERE="$(cd "$(dirname "$0")" && pwd)"
CACHE="${VERIFY_SWIFT_CACHE:-${TMPDIR:-/tmp}/verify-composer-overlap-swift}"
SDK="$(xcrun --sdk macosx --show-sdk-path)"
FLAGS=(-sdk "$SDK" -target "$(uname -m)-apple-ios16.4-macabi" -swift-version 5 -Onone -module-cache-path "$CACHE"
	-Fsystem "$SDK/System/iOSSupport/System/Library/Frameworks" -L "$SDK/System/iOSSupport/usr/lib")

mkdir -p "$WORK/traces" "$CACHE"
xcrun swiftc "${FLAGS[@]}" -emit-library -static -emit-module -parse-as-library -module-name ExpoModulesCore \
	-emit-module-path "$WORK/ExpoModulesCore.swiftmodule" -o "$WORK/libExpoModulesCore.a" "$HERE/ExpoModulesCore.swift"
xcrun swiftc "${FLAGS[@]}" -I "$WORK" -L "$WORK" -lExpoModulesCore -module-name AnchorOrders \
	-o "$WORK/anchor-orders" "$HERE/main.swift" "$ANCHOR"
"$WORK/anchor-orders" "$WORK/traces"
