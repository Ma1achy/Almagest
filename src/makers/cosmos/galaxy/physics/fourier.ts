export function bitReversal(n: number) {
  const swaps: number[] = [];
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (i < j) swaps.push(i, j);
  }
  return swaps;
}

export function fft(re: Float64Array, im: Float64Array, inverse: boolean) {
  const n = re.length;
  const swaps = bitReversal(n);
  for (let k = 0; k < swaps.length; k += 2) {
    const i = swaps[k]!, j = swaps[k + 1]!;
    [re[i], re[j]] = [re[j]!, re[i]!];
    [im[i], im[j]] = [im[j]!, im[i]!];
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const u = i + j, v = u + len / 2;
        const xr = re[v]! * cr - im[v]! * ci, xi = re[v]! * ci + im[v]! * cr;
        re[v] = re[u]! - xr;
        im[v] = im[u]! - xi;
        re[u]! += xr;
        im[u]! += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
