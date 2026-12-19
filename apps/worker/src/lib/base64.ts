/** Base64 for stored bytes (no imports: the database schema uses it too). */

/**
 * The runtime's own base64 (Uint8Array.fromBase64 / toBase64) where it has it: the
 * character-by-character way below took most of a request's time for a big file.
 */
const nativeB64 = Uint8Array as unknown as {
  fromBase64?: (s: string) => Uint8Array<ArrayBuffer>;
  prototype: { toBase64?: (this: Uint8Array) => string };
};

export function toBase64(bytes: Uint8Array): string {
  const own = nativeB64.prototype.toBase64;
  if (own) return own.call(bytes);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export function fromBase64(data: string): Uint8Array<ArrayBuffer> {
  if (nativeB64.fromBase64) return nativeB64.fromBase64(data);
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
