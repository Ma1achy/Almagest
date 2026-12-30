import { clamp, hash4, mix, noise, smooth } from '../../../noise';

// source: wild-worlds stairs.ts pools, Goldenfeld–Chan–Veysey fluted rim dam form, dimensions in metres.
export function rimPool(xM: number, yM: number, spacingM: number, cellM: number, seed: number,
  slopeM: (acrossM: number, uphillM: number) => number) {
  const a = spacingM;
  const ripple = (scale: number, z: number) => noise(xM / (scale * a), yM / (scale * a), z, seed);
  const x = xM + a * (0.42 * ripple(0.9, 1) + 0.055 * ripple(0.27, 2) + 0.012 * ripple(0.075, 3));
  const y = yM + a * (0.30 * ripple(0.9, 7) + 0.045 * ripple(0.27, 8) + 0.010 * ripple(0.075, 9));
  const ci = Math.floor(x / a), cj = Math.floor(y / (0.62 * a));
  let nearest = Infinity, px = 0, py = 0, key = 0;
  let dam = -Infinity, open = 1;
  const lip = 0.012 * a, wide = 0.030 * a;
  const rim = lip * (1 + 0.35 * clamp(ripple(0.12, 4) * 0.5, -1, 1));
  const fluting = smooth(0.12 * a, 0.02 * a, cellM * 4);
  let level = 0, deep = 0;
  for (const search of [true, false]) {
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const h = hash4(i, j, 5, seed);
      const qx = (i + 0.12 + 0.76 * (h & 1023) / 1023) * a;
      const qy = (j + 0.12 + 0.76 * ((h >>> 10) & 1023) / 1023) * a * 0.62;
      const distance2 = (x - qx) ** 2 + ((y - qy) * 1.5) ** 2;
      if (search) {
        if (distance2 < nearest) {
          nearest = distance2;
          px = qx;
          py = qy;
          key = h;
        }
        continue;
      }
      if (h === key) continue;
      const separation = Math.max(0.05, Math.hypot(qx - px, (qy - py) * 1.5));
      const gap = (distance2 - nearest) / (2 * separation);
      if (gap > 0.35 * a) continue;
      const other = slopeM(qx, qy);
      if (other <= level + 0.004 * a) {
        const edge = 0.35 * smooth(0.25 * wide, 1.6 * wide, gap) + 0.65 * smooth(0.5 * wide, 0.30 * a, gap);
        dam = Math.max(dam, level + rim - (lip + deep) * edge);
        open = Math.min(open, smooth(wide * 0.6, wide * 4, gap));
      } else {
        const fall = other - level;
        const width = wide * 0.8 + 0.30 * fall;
        const t = gap / width;
        if (t < 1.6) {
          let drape = 0;
          if (fluting > 0.005) {
            const strength = 0.35 + 0.9 * smooth(-0.3, 0.4, ripple(0.5, 11) * 0.5);
            const flute = Math.abs(0.38 * ripple(0.062, 6) + 0.25 * ripple(0.023, 7));
            drape = 0.09 * fall * fluting * strength * Math.min(flute, 1.2);
          }
          const edge = t - 0.14 * smooth(0.25, 0.7, t) * (0.5 - drape / Math.max(0.01, 0.1 * fall));
          dam = Math.max(dam, other + rim - (fall + rim + 0.5 * deep) * smooth(0, 1, edge));
        }
        open = Math.min(open, smooth(0.7 * width, 1.6 * width + wide, gap));
      }
    }
    if (search) {
      level = slopeM(px, py);
      deep = a * mix(0.028, 0.055, ((key >>> 13) & 255) / 255);
    }
  }
  const floor = level - deep * (0.65 + 0.35 * clamp(ripple(0.4, 5) * 0.5, -1, 1)) * smooth(0, 0.5, open) - 0.02 * a * open;
  const u = xM / (0.1 * a), v = yM / (0.1 * a);
  const rolls = noise(u, v, 0, seed + 9) + 0.6 * noise(u * 1.6 + v * 1.2 + 7.7, v * 1.6 - u * 1.2 + 3.3, 1.7, seed + 10);
  const heightM = Math.max(floor, Math.min(dam, level + 1.4)) + 0.0012 * a * fluting * rolls;
  const dry = ((key >>> 21) & 255) / 255 < 0.13;
  return { heightM, depthM: dry ? 0 : Math.max(0, level - 0.006 * a - heightM) };
}
