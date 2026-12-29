/** Four floats per pixel from the words of packed-light.wgsl. The last is zero. */
export function unpackLight(words: Uint32Array) {
  const out = new Float32Array(4 * words.length);
  words.forEach((w, i) => {
    const scale = 2 ** ((w >>> 24 & 127) - 58);
    out[4 * i] = (w >>> 16 & 255) * scale;
    out[4 * i + 1] = .5 * ((w >>> 8 & 255) | (w >>> 31) << 8) * scale;
    out[4 * i + 2] = (w & 255) * scale;
  });
  return out;
}
