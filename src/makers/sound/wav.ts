export interface Wav { readonly bytes: Uint8Array<ArrayBuffer>; readonly fullScalePa: number }
const HEAD = 44, FULL = 32767, HEADROOM = 0.92;
// source: Multimedia Programming Interface and Data Specifications 1.0 (IBM and Microsoft 1991), RIFF WAVE, 16 bits, one block of all channels a sample.
export function wavOf(channels: readonly Float32Array[], sampleRateHz: number): Wav {
  const wide = 2 * channels.length, long = channels[0]?.length ?? 0, loudest = channels.reduce((most, samples) => samples.reduce((m, x) => Math.max(m, Math.abs(x)), most), 0), fullScalePa = loudest > 0 ? loudest / HEADROOM : 1;
  const bytes = new Uint8Array(HEAD + wide * long), view = new DataView(bytes.buffer), text = (at: number, word: string) => { for (let i = 0; i < word.length; i++) bytes[at + i] = word.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, channels.length, true); view.setUint32(24, sampleRateHz, true); view.setUint32(28, wide * sampleRateHz, true);
  view.setUint16(32, wide, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, wide * long, true);
  channels.forEach((samples, c) => { samples.forEach((x, i) => { view.setInt16(HEAD + wide * i + 2 * c, Math.round(FULL * x / fullScalePa), true); }); });
  return { bytes, fullScalePa };
}
