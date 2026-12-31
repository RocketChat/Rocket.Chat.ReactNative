// https://github.com/kevlened/hex-lite/blob/9c11ba75e79245e31047f8b7b86236be21dd4dfc/browser.mjs
export function fromUint8Array(uint8Array: Uint8Array) {
	return uint8Array.reduce((hex, byte) => hex + byte.toString(16).padStart(2, '0'), '');
}

export function toUint8Array(hex: string) {
	if (hex.length % 2) throw new Error(`invalid hex:${hex}`);
	const bytes = new Uint8Array(hex.length / 2);
	for (let index = 0; index < bytes.length; index += 1) {
		bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
	}
	return bytes;
}

export function fromBuffer(buffer: ArrayBuffer | Uint8Array) {
	return fromUint8Array(new Uint8Array(buffer));
}

export function toBuffer(hex: string) {
	return toUint8Array(hex).buffer;
}
