import { expect, it } from 'vitest';
import { ANGLES, BEARINGS, FAR, HEIGHTS, SHARE, THICK, angleAt, hanging, rowOf, warmth } from '../../../../../src/makers/land/planet-sites/ejecta';

// source: cloud/dinosaurs, impact.py cloud, 400 000 balls, hot and rays
const OLD = {
  150: { up: [1, 1], r: [1.1697, 1.0634], theta: [0.0376, 0.0586], T: [2541.2, 1341.1] }, 200: { up: [1, 1], r: [1.2211, 1.0784], theta: [0.048, 0.0768], T: [2381.9, 1208.5] },
  1500: { up: [0.8555, 0.3384], r: [2.1872, 1.6747], theta: [0.2016, 0.5864], T: [1241.9, 474] }, 14400: { up: [0.3021, 0.0154], r: [9.1781, 2.5644], theta: [0.3906, 1.6038], T: [497.8, 140.6] },
} as const;
it('throws as the old program threw', () => {
  for (const [t, was] of Object.entries(OLD)) {
    const { told } = hanging(+t); for (const s of [0, 1] as const) {
      expect(Math.abs(told.up[s] - was.up[s]), `up ${t}`).toBeLessThan(0.004);
      expect(Math.abs(told.r[s] / was.r[s] - 1), `height ${t}`).toBeLessThan(s && t === '14400' ? 0.03 : 0.01);
      expect(Math.abs(told.theta[s] / was.theta[s] - 1), `angle ${t}`).toBeLessThan(0.03);
      expect(warmth(+t)[s]).toBeCloseTo(was.T[s], 0);
    }
  }
}, 60_000);
it('stands over the horizon of Hell Creek as thick as in the old picture', () => {
  const h = hanging(150), th = 3100e3 / 6371e3, S = [0, 0, 1], up = [Math.sin(-th), 0, Math.cos(th)], look = [Math.cos(th), 0, Math.sin(th)], left = [0, 1, 0];
  const at = (p: number[]) => {
    const r = Math.hypot(...p);
    if (r >= FAR || r < 1) return 0;
    const u = rowOf(r),
      v = Math.sqrt(Math.acos(p[2]! * S[2]! / r) / Math.PI) * (ANGLES - 1),
      i = Math.floor(u),
      j = Math.floor(v),
      w = ((Math.atan2(p[1]!, p[0]!) / (2 * Math.PI) + 1) % 1) * BEARINGS,
      k = Math.floor(w),
      round = h.round[k % BEARINGS]! * (1 - w + k) + h.round[(k + 1) % BEARINGS]! * (w - k);
    let n = 0;
    for (const [a, x] of [[0, 1 - u + i], [1, u - i]] as const) for (const [b, y] of [[0, 1 - v + j], [1, v - j]] as const) {
      const c = 2 * ((j + b) * HEIGHTS + i + a);
      n += x * y * (SHARE[0] * h.cells[c]! + SHARE[1] * round * h.cells[c + 1]!);
    }
    return n;
  };
  const thick = (
    el: number,
    az: number) => {
      let n = 0;
      const ds = 4e-3;
      for (let s = ds / 2; s < 1.2; s += ds) {
        const f = [0, 1, 2].map(k => up[k]! + s * (Math.cos(el) * (Math.cos(az) * look[k]! + Math.sin(az) * left[k]!) + Math.sin(el) * up[k]!));
        n += at(f) * s * s * ds;
      }
      return n * THICK.ground;
    };
  // source: Hell Creek picture at 1600 × 900, means over 200 × 30 pixel patches before blur
  const pitch = Math.asin(0.18 / Math.hypot(0.55, 0.84, 0.18)),
    px = Math.tan(29 * Math.PI / 180) / 800,
    patch = (y: number) => {
      let s = 0;
      for (let i = 0; i < 20; i++) for (let j = 0; j < 3; j++) s += thick(pitch + Math.atan((450 - y + 10 * (j - 1)) * px), Math.atan((10 * i - 95) * px / Math.cos(pitch)));
      return s / 60;
    };
  expect(angleAt(ANGLES - 1)).toBeCloseTo(Math.PI, 9); for (const [y, was] of [[300, 0.2268], [360, 0.8582], [420, 2.9788], [480, 5.8163], [520, 6.38]] as const) {
    const now = patch(y);
    expect(Math.abs(now / was - 1), `row ${y}: ${now}, then ${was}`).toBeLessThan(0.15);
  }
}, 60_000);
