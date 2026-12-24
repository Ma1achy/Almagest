/**
 * The gas response of a spiral arm (tools/gas/roberts-table.json, 11 MB of text) as the page carries it: for every point of the grid
 * the phase of the peak and 64 phase averages. An average is one of 65536 steps between the logarithms of the row's least and
 * greatest, so its relative error is the same for faint and dense gas: under 1e-4. Second differences along the phase, the high
 * bytes before the low ones, make it small when the server compresses it.
 */
export interface ResponseTable { axes: number[][]; peaks: Uint8Array; profiles: Float64Array }

const N = 64, STEPS = 65535;

export function pack(axes: number[][], rows: number[][]): string {
  const n = rows.length, out = new Uint8Array(n * (1 + 2 * N)), range = new Float32Array(2 * n);
  rows.forEach((row, i) => {
    const logs = row.slice(5, 5 + N).map(Math.log);
    range[2 * i] = Math.min(...logs); range[2 * i + 1] = Math.max(...logs);
    out[i] = row[2]!;
    const lo = range[2 * i]!, step = (range[2 * i + 1]! - lo) / STEPS || 1;
    let was = 0, slope = 0;
    logs.forEach((v, j) => {
      const q = Math.max(0, Math.min(STEPS, Math.round((v - lo) / step))), d = q - was, bend = (d - slope) << 16 >> 16, z = (bend << 1 ^ bend >> 31) & 0xffff;
      was = q; slope = d;
      out[n + i * N + j] = z >> 8; out[n + (n + i) * N + j] = z & 255;
    });
  });
  const text = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
  return [JSON.stringify(axes), text(new Uint8Array(range.buffer)), text(out)].join('\n');
}

export function unpack(source: string): ResponseTable {
  const [head, ends, body] = source.trim().split('\n'), bytes = (t: string) => { const s = atob(t), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return b; };
  const range = new Float32Array(bytes(ends!).buffer), b = bytes(body!), n = range.length / 2, profiles = new Float64Array(n * N);
  for (let i = 0; i < n; i++) {
    const lo = range[2 * i]!, step = (range[2 * i + 1]! - lo) / STEPS || 1;
    let q = 0, slope = 0;
    for (let j = 0; j < N; j++) {
      const z = b[n + i * N + j]! << 8 | b[n + (n + i) * N + j]!;
      // Sums wrap at 16 bits as the differences did.
      slope = slope + (z >> 1 ^ -(z & 1)) | 0; q = q + slope & 0xffff;
      profiles[i * N + j] = Math.exp(lo + q * step);
    }
  }
  return { axes: JSON.parse(head!) as number[][], peaks: b.slice(0, n), profiles };
}
