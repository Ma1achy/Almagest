// source: ocean-2/planet-ocean/src/tiles.rs fft2() — in-place inverse 2D radix-2 FFT.
export function inverseFft2(real: Float32Array, imag: Float32Array, size: number): void {
  const bits = Math.round(Math.log2(size));
  const rev = new Uint32Array(size);
  for (let i = 0; i < size; i++) {
    let x = i;
    let r = 0;
    for (let b = 0; b < bits; b++) {
      r = (r << 1) | (x & 1);
      x >>>= 1;
    }
    rev[i] = r;
  }
  const half = size >> 1;
  const twRe = new Float32Array(half);
  const twIm = new Float32Array(half);
  for (let i = 0; i < half; i++) {
    const ang = (2 * Math.PI * i) / size;
    twRe[i] = Math.cos(ang);
    twIm[i] = Math.sin(ang);
  }

  const lineRe = new Float32Array(size);
  const lineIm = new Float32Array(size);
  const transformLine = () => {
    for (let i = 0; i < size; i++) {
      const r = rev[i]!;
      if (i < r) {
        const tr = lineRe[i]!; lineRe[i] = lineRe[r]!; lineRe[r] = tr;
        const ti = lineIm[i]!; lineIm[i] = lineIm[r]!; lineIm[r] = ti;
      }
    }
    for (let s = 1; s < size; s <<= 1) {
      const stride = size / (2 * s);
      for (let i = 0; i < size; i += 2 * s) {
        for (let k = 0; k < s; k++) {
          const wr = twRe[k * stride]!;
          const wi = twIm[k * stride]!;
          const yr = lineRe[i + k + s]!;
          const yi = lineIm[i + k + s]!;
          const tr = yr * wr - yi * wi;
          const ti = yr * wi + yi * wr;
          const xr = lineRe[i + k]!;
          const xi = lineIm[i + k]!;
          lineRe[i + k] = xr + tr;
          lineIm[i + k] = xi + ti;
          lineRe[i + k + s] = xr - tr;
          lineIm[i + k + s] = xi - ti;
        }
      }
    }
  };

  for (let j = 0; j < size; j++) {
    const row = j * size;
    let nonZero = false;
    for (let i = 0; i < size; i++) {
      const a = real[row + i]!;
      const b = imag[row + i]!;
      lineRe[i] = a;
      lineIm[i] = b;
      if (a !== 0 || b !== 0) nonZero = true;
    }
    if (!nonZero) continue;
    transformLine();
    for (let i = 0; i < size; i++) {
      real[row + i] = lineRe[i]!;
      imag[row + i] = lineIm[i]!;
    }
  }

  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      lineRe[j] = real[j * size + i]!;
      lineIm[j] = imag[j * size + i]!;
    }
    transformLine();
    for (let j = 0; j < size; j++) {
      real[j * size + i] = lineRe[j]!;
      imag[j * size + i] = lineIm[j]!;
    }
  }
}
