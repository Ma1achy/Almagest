/** RGBA bytes as a PNG file, packed loosely (stored blocks): the same in a page, a worker and node. */
export function pngOf(rgba: ArrayLike<number>, width: number, height: number): Uint8Array {
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let i = 0; i < width * 4; i++) raw[y * (width * 4 + 1) + 1 + i] = rgba[y * width * 4 + i]!;
  // source: RFC 1950 and 1951, a zlib stream of stored blocks of at most 65535 bytes; RFC 1950 Adler-32.
  const blocks = Math.ceil(raw.length / 65535), stream = new Uint8Array(2 + raw.length + 5 * blocks + 4), view = new DataView(stream.buffer);
  stream.set([0x78, 0x01]);
  let at = 2, a = 1, b = 0;
  for (let from = 0; from < raw.length; from += 65535) {
    const part = raw.subarray(from, from + 65535);
    stream[at] = from + 65535 >= raw.length ? 1 : 0;
    view.setUint16(at + 1, part.length, true);
    view.setUint16(at + 3, ~part.length & 0xffff, true);
    stream.set(part, at + 5);
    at += 5 + part.length;
  }
  for (const byte of raw) { a = (a + byte) % 65521; b = (b + a) % 65521; }
  view.setUint32(at, (b << 16 | a) >>> 0);
  const head = new Uint8Array(13), sizes = new DataView(head.buffer);
  sizes.setUint32(0, width); sizes.setUint32(4, height); head.set([8, 6], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', stream), chunk('IEND', new Uint8Array(0))];
  const file = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let end = 0;
  for (const p of parts) { file.set(p, end); end += p.length; }
  return file;
}
// source: PNG specification, annex D, CRC of chunk type and data
function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length), view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let c = ~0;
  for (let i = 4; i < 8 + data.length; i++) {
    c ^= out[i]!;
    for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0);
  }
  view.setUint32(8 + data.length, ~c >>> 0);
  return out;
}

export function base64Of(bytes: Uint8Array) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
