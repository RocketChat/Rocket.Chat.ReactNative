#!/bin/bash
set -euo pipefail

module_dir="$(cd "$(dirname "$0")/.." && pwd)"
rust_dir="$module_dir/rust"
output_dir="$rust_dir/target/apple/$PLATFORM_NAME"
library_name="librocketchat_message_parser_ffi.a"

export PATH="${CARGO_HOME:-$HOME/.cargo}/bin:/opt/homebrew/opt/rustup/bin:/usr/local/opt/rustup/bin:$PATH"
unset SDKROOT

rust_target_for() {
	case "$PLATFORM_NAME/$1" in
		iphoneos/arm64) echo aarch64-apple-ios ;;
		iphonesimulator/arm64) echo aarch64-apple-ios-sim ;;
		iphonesimulator/x86_64) echo x86_64-apple-ios ;;
		*)
			echo "error: no Rust target for $PLATFORM_NAME $1" >&2
			exit 1
			;;
	esac
}

exported_symbols=(_rocketchat_message_parser_parse _rocketchat_message_parser_free)
linker_symbol_flags=()
for symbol in "${exported_symbols[@]}"; do
	linker_symbol_flags+=(-u "$symbol" -exported_symbol "$symbol")
done

case "$PLATFORM_NAME" in
	iphoneos) linker_platform=ios ;;
	iphonesimulator) linker_platform=ios-simulator ;;
	*)
		echo "error: no linker platform for $PLATFORM_NAME" >&2
		exit 1
		;;
esac

target_flags=()
for arch in $ARCHS; do
	target_flags+=(--target "$(rust_target_for "$arch")")
done
cd "$rust_dir"
cargo build --release --locked --target-dir "$rust_dir/target" "${target_flags[@]}"

mkdir -p "$output_dir"
prelinked_objects=()
for arch in $ARCHS; do
	rust_target="$(rust_target_for "$arch")"
	prelinked_object="$output_dir/rocketchat_message_parser_ffi-$arch.o"
	xcrun ld -r -arch "$arch" -platform_version "$linker_platform" "$IPHONEOS_DEPLOYMENT_TARGET" "$SDK_VERSION" \
		"${linker_symbol_flags[@]}" "$rust_dir/target/$rust_target/release/$library_name" -o "$prelinked_object"
	prelinked_objects+=("$prelinked_object")
done

ZERO_AR_DATE=1 xcrun libtool -static -o "$output_dir/$library_name.new" "${prelinked_objects[@]}"
if cmp -s "$output_dir/$library_name.new" "$output_dir/$library_name"; then
	rm "$output_dir/$library_name.new"
else
	mv "$output_dir/$library_name.new" "$output_dir/$library_name"
fi
