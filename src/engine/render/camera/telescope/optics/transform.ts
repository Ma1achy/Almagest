const twiddleTables = new Map<number, Float64Array>();
function twiddleTable(n: number, inverse: boolean) {
  const key = inverse ? -n : n;
  let table = twiddleTables.get(key);
  if (!table) {
    table = new Float64Array(2 * n);
    for (let half = 1; half < n; half <<= 1) {
      const ang = ((inverse ? 1.0 : -1.0) * Math.PI) / half;
      const stepRe = Math.cos(ang), stepIm = Math.sin(ang);
      let wRe = 1.0, wIm = 0.0;
      for (let k = 0; k < half; k++) {
        table[2 * (half + k)] = wRe;
        table[2 * (half + k) + 1] = wIm;
        const next = wRe * stepRe - wIm * stepIm;
        wIm = wRe * stepIm + wIm * stepRe;
        wRe = next;
      }
    }
    twiddleTables.set(key, table);
  }
  return table;
}

export function fft1dStrided(
  re: Float64Array,
  im: Float64Array,
  offset: number,
  stride: number,
  n: number,
  inverse: boolean,
): void {
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const ai = offset + i * stride;
      const aj = offset + j * stride;
      const tr = re[ai]!;
      const ti = im[ai]!;
      re[ai] = re[aj]!;
      im[ai] = im[aj]!;
      re[aj] = tr;
      im[aj] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  const twiddles = twiddleTable(n, inverse);
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    for (let start = 0; start < n; start += len) {
      for (let k = 0; k < half; k++) {
        const wRe = twiddles[2 * (half + k)]!, wIm = twiddles[2 * (half + k) + 1]!;
        const uIdx = offset + (start + k) * stride;
        const vIdx = offset + (start + k + half) * stride;
        const vr = re[vIdx]! * wRe - im[vIdx]! * wIm;
        const vi = re[vIdx]! * wIm + im[vIdx]! * wRe;
        const ur = re[uIdx]!;
        const ui = im[uIdx]!;
        re[uIdx] = ur + vr;
        im[uIdx] = ui + vi;
        re[vIdx] = ur - vr;
        im[vIdx] = ui - vi;
      }
    }
  }

  if (inverse) {
    const invN = 1.0 / n;
    for (let i = 0; i < n; i++) {
      const idx = offset + i * stride;
      re[idx] = re[idx]! * invN;
      im[idx] = im[idx]! * invN;
    }
  }
}
