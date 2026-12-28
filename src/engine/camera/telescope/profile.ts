export function measurePsfFwhmArcsec(psf: Float32Array, gridSize: number, angularStepArcsec: number): number {
  const c = gridSize >> 1;
  const peak = psf[c * gridSize + c] ?? 0;
  if (peak <= 0) return 0;
  const halfMax = 0.5 * peak;
  const maxR = Math.min(c - 2, 64);
  const stepR = 0.125;
  const nAngles = 32;

  let prevVal = peak;
  let prevR = 0.0;
  for (let r = stepR; r <= maxR; r += stepR) {
    let sum = 0.0;
    for (let a = 0; a < nAngles; a++) {
      const th = (2.0 * Math.PI * a) / nAngles;
      sum += sampleCenteredPsfBilinear(psf, gridSize, r * Math.cos(th), r * Math.sin(th));
    }
    const v = sum / nAngles;
    if (v <= halfMax) {
      const t = (prevVal - halfMax) / Math.max(prevVal - v, 1e-12);
      const rHalfPx = prevR + Math.min(Math.max(t, 0.0), 1.0) * stepR;
      return 2.0 * rHalfPx * angularStepArcsec;
    }
    prevVal = v;
    prevR = r;
  }
  return 2.0 * maxR * angularStepArcsec;
}

function sampleCenteredPsfBilinear(psf: Float32Array, n: number, dx: number, dy: number): number {
  const c = n >> 1;
  const fx = c + dx;
  const fy = c + dy;
  if (fx < 0.0 || fy < 0.0 || fx >= n - 1.001 || fy >= n - 1.001) {
    return 0.0;
  }
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const r0 = iy * n + ix;
  const r1 = r0 + n;
  const v0 = (psf[r0] ?? 0) * (1.0 - tx) + (psf[r0 + 1] ?? 0) * tx;
  const v1 = (psf[r1] ?? 0) * (1.0 - tx) + (psf[r1 + 1] ?? 0) * tx;
  return v0 * (1.0 - ty) + v1 * ty;
}
