/**
 * The gas response of a spiral arm (tools/gas/roberts-table.json, 11 MB of text) as the page carries it: for every point of the grid
 * the phase of the peak and 64 phase averages in single precision. Coarser steps (7e-5 of a value) let other star-forming regions
 * appear, as they are placed by comparing with a drawn number. Second differences of the bits along the phase, the high bytes before
 * the low ones, make it small when the server compresses it.
 */
export interface ResponseTable { axes: number[][]; peaks: Uint8Array; profiles: Float64Array }

const N = 64, BYTES = 4;

export function pack(axes: number[][], rows: number[][]): string {
  const n = rows.length, out = new Uint8Array(n * (1 + BYTES * N)), bits = new Uint32Array(1), value = new Float32Array(bits.buffer);
  rows.forEach((row, i) => {
    let was = 0, slope = 0;
    out[i] = row[2]!;
    for (let j = 0; j < N; j++) {
      value[0] = row[5 + j]!;
      const d = bits[0]! - was | 0, bend = d - slope | 0, z = bend << 1 ^ bend >> 31;
      was = bits[0]!; slope = d;
      for (let k = 0; k < BYTES; k++) out[n + (k * n + i) * N + j] = z >>> 8 * (BYTES - 1 - k);
    }
  });
  let text = '';
  for (let i = 0; i < out.length; i += 8192) text += String.fromCharCode(...out.subarray(i, i + 8192));
  return JSON.stringify(axes) + '\n' + btoa(text);
}

export function unpack(source: string): ResponseTable {
  const [head, body] = source.trim().split('\n'), text = atob(body!), n = text.length / (1 + BYTES * N);
  const peaks = new Uint8Array(n), profiles = new Float64Array(n * N), bits = new Uint32Array(1), value = new Float32Array(bits.buffer);
  for (let i = 0; i < n; i++) {
    peaks[i] = text.charCodeAt(i);
    let slope = 0; bits[0] = 0;
    for (let j = 0; j < N; j++) {
      let z = 0;
      for (let k = 0; k < BYTES; k++) z = z << 8 | text.charCodeAt(n + (k * n + i) * N + j);
      slope = slope + (z >>> 1 ^ -(z & 1)) | 0; bits[0] = bits[0]! + slope;
      profiles[i * N + j] = value[0]!;
    }
  }
  return { axes: JSON.parse(head!) as number[][], peaks, profiles };
}
