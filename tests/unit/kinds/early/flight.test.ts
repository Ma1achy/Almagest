// The flight outward as a film, against flight.py of cloud/early-universe (tests/fixtures/flight.json, tools/early/flight-numbers.py).
import { describe, expect, test } from 'vitest';
import { DARK_AT, DARK_SIZE, darkOf, layersOf } from '../../../../src/kinds/early/web/dark';
import { DARK, FPS, SPAN, TAN, darkLook, flight, flightView, flightWords, leaving, neighbourRows } from '../../../../src/kinds/early/web/flight';
import { closeOf, youngOf } from '../../../../src/kinds/early/gas/young/view';
import { zAtChi } from '../../../../src/universe/time/cosmology';
import OLD from '../../../fixtures/flight.json';

const near = (a: number, b: number, share: number, least = 0) => expect(Math.abs(a - b), `${a} against ${b}`).toBeLessThanOrEqual(share * Math.abs(b) + least);
describe('the flight outward', () => {
  test('way, speed and the melt of the gas', () => {
    const f = flight(); expect(f.lit).toBe(OLD.lit); OLD.x.forEach((x, i) => near(f.x[31 * i]!, x, 1e-4)); OLD.v.forEach((v, i) => near(f.v[31 * i]!, v, 2e-3)); OLD.melt.forEach((m, i) => near(f.melt[7 * i]!, m, 0, 2e-3)); expect(f.x.length).toBe(f.lit + DARK); expect(SPAN[1] * FPS).toBeCloseTo(f.x.length - 1, 6);
  });
  test('a line has all the light its galaxy sends while the shutter is open, and its middle', () => {
    // fs_streak summed along the line: light over distance squared, even in time
    const foc = 320 / TAN; OLD.streaks.a.forEach(([ax, ay, az], i) => {
      const [bx, by, bz] = OLD.streaks.b[i]!, cz = Math.max(bz!, 1.2), P = [ax! / az! * foc, -ay! / az! * foc], Q = [bx! / cz * foc, -by! / cz * foc], N = 4000; let sum = 0, sx = 0, sy = 0;
      for (let k = 0; k < N; k++) { const s = (k + .5) / N, z = 1 / ((1 - s) / az! + s / cz), x = 320 + P[0]! + (Q[0]! - P[0]!) * s, y = 180 + P[1]! + (Q[1]! - P[1]!) * s; if (x < .5 || y < .5 || x > 639.5 || y > 359.5) continue; const w = (1 / cz - 1 / az!) / (az! - bz!) * Math.exp(-((z / 34) ** 2)) / N; sum += w; sx += w * x; sy += w * y; }
      const [light, mx, my] = OLD.streaks.line[i]!; near(sum, light!, .05); /* the old steps are coarse on a short line: fifty times finer they give this sum */ near(sx / sum - .5, mx!, 0, 1.5); near(sy / sum - .5, my!, 0, 1.5);
    });
  });
  test('the dark ages: the field that flows past, its spread, hydrogen and the glow', () => {
    const made = darkOf(1), [nx, n] = DARK_SIZE, get = (x: number, y: number, z: number) => made.field[((x - DARK_AT[0] + 4000) * n + y - DARK_AT[1]) * n + z - DARK_AT[2]]! / 127 * made.most; let k = 0, q = 0, all = 0; expect(made.field).toHaveLength(nx * n * n); expect(made.spread).toHaveLength(DARK);
    for (let x = 45; x < 350; x += 60) for (const y of [30, 80, 130]) for (const z of [55, 100]) { const v = OLD.field.some[k++]!; q += (get(x, y, z) - v) ** 2; all += v * v; } expect(Math.sqrt(q / all)).toBeLessThan(.05);
    const f = flight(), at = (x: number, y: number, z: number) => { const i = Math.floor(x), j = Math.floor(y), l = Math.floor(z), a = x - i, b = y - j, c = z - l; let s = 0; for (let m = 0; m < 8; m++) s += (m & 1 ? a : 1 - a) * (m & 2 ? b : 1 - b) * (m & 4 ? c : 1 - c) * get(i + (m & 1), j + (m >> 1 & 1), l + (m >> 2)); return s; };
    for (const [i, z, , ...rest] of OLD.dark) {
      const L = darkLook(i!, f.x[f.lit + i!]!); near(zAtChi(f.x[f.lit + i!]!), z!, 1e-3); const sum = [0, 0, 0], sq = [0, 0, 0], W = 48, H = 27;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = (2 * (x + .5) / W - 1) * TAN, v = (1 - 2 * (y + .5) / H) * TAN * H / W; let s = 0; for (const [d, w] of layersOf(L.gone)) s += w * at(L.gone + d + 40, 80 + u * d, 80 + v * d); s /= made.spread[i!]!; for (let c = 0; c < 3; c++) { const p = L.fog[c]! * Math.exp(.55 * s) + L.glow[c]! * (1 + L.ripple * s); sum[c]! += p / (W * H); sq[c]! += p * p / (W * H); } }
      for (let c = 0; c < 3; c++) { near(sum[c]!, rest[c]!, .04, 1e-4); near(Math.sqrt(Math.max(0, sq[c]! - sum[c]! ** 2)), rest[3 + c]!, .15, 1e-3); }
    }
  }, 300000);
  test('leaving home: one galaxy, its neighbours, and then the first view', () => {
    expect(youngOf({ web: 'flight', webMoment: -1 })).toBe('home'); expect(youngOf({ web: 'flight', webMoment: 0 })).toBeNull(); expect(youngOf({ web: 'flight' })).toBeNull(); expect(closeOf('home').width).toBe(100);
    expect(leaving(SPAN[0])!.zoom).toBeCloseTo(.55, 6); expect(leaving(-1 / FPS)!.zoom).toBeCloseTo(60.5, 5); expect(leaving(SPAN[0])!.share).toBe(1); expect(leaving(-1 / FPS)!.share).toBeLessThan(.1); expect(leaving(0)).toBeNull();
    const v = flightView({ web: 'flight', webMoment: -2 }, 1, 6), rows = neighbourRows(v); expect(rows.every(Number.isFinite)).toBe(true); expect(v.share).toBe(0); expect(v.eyes).toHaveLength(0);
    // early-stamps.wgsl finds place, size, flatness and roll again
    for (let i = 0; i < rows.length; i += 12 * 17) { const r = rows.subarray(i, i + 12), x = [0, 1, 2].map(k => r[k]! - v.eye[k]!), a = [r[4]!, r[5]!, r[6]!], dot = (p: readonly number[], q: readonly number[]) => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!, z = dot(x, v.rows[2]), l = Math.hypot(...x), [px, py, size, q, roll] = OLD.near[i / 12]!;
      near((dot(x, v.rows[0]) / z / v.tan + 1) / 2, px!, 0, 1e-4); near(.5 - dot(x, v.rows[1]) / z / v.tan * 8 / 9, py!, 0, 1e-4); near(640 / v.tan * r[3]! / z, size!, 1e-3); near(Math.abs(dot(x, a)) / l, q!, 0, 1e-3); expect(Math.hypot(...a)).toBeCloseTo(1, 4);
      const n = [x[1]! * a[2]! - x[2]! * a[1]!, x[2]! * a[0]! - x[0]! * a[2]!, x[0]! * a[1]! - x[1]! * a[0]!], u = dot(n, v.rows[0]), w = -dot(n, v.rows[1]); if (q! < .95) expect(Math.abs(Math.sin(Math.atan2(w, u) - roll!))).toBeLessThan(.35); }
  });
  test('every moment has a view: slow with gas, fast with lines, then the dark', () => {
    const f = flight(); for (let i = -84; i < f.x.length; i += 7) { const v = flightView({ web: 'flight', webMoment: i / FPS }, 1, 6), all = [...v.eye, ...v.rows.flat(), v.exposure, v.melt, v.share!, v.unit, v.lift, ...v.dark ? [...v.dark.fog, ...v.dark.glow, v.dark.gone] : []]; expect(all.every(Number.isFinite), `${i}`).toBe(true); expect(flightWords(i / FPS)).not.toMatch(/NaN|undefined/); }
    const fast = f.v.findIndex(v => v > 20), v = flightView({ web: 'flight', webMoment: fast / FPS }, 1, 6); expect(v.eyes).toHaveLength(0); expect(v.melt).toBe(1); expect(v.shut).toBeGreaterThan(8); expect(v.people.length).toBeGreaterThan(0);
    const slow = flightView({ web: 'flight', webMoment: 1 }, 1, 6); expect(slow.eyes).toHaveLength(1); expect(slow.shut).toBe(0); expect(slow.melt).toBe(0); const dark = flightView({ web: 'flight', webMoment: (f.lit + 20) / FPS }, 1, 6); expect(dark.share).toBe(0); expect(dark.people).toHaveLength(0); expect(dark.dark!.share).toBe(1);
  });
});
