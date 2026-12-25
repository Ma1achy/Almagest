/**
 * A page of a made world (made.ts). Beside height and shares of soils it holds what the old light needs of the place, in the page's free bytes:
 * state.y: how much of the sky over the slope other ground hides, 0 none to 255 all (planet-surfaces/render.ts, open); and on a world that glows by its own melt
 * state.z: root of the share that lies open, height.y: warmth of the crust, K, and cover.x: root of the slopes' spread, which stands in height.y elsewhere.
 */
import { C, CHANNELS } from '../../../land-makers/planet-surfaces/height.ts';
import { crustT } from '../../../land-makers/planet-surfaces/heat.ts';
import { CELLS, STORE, direction, nodeAt, texelM } from './cube';
import { coastal, grains, groundSent } from '../../../land-makers/cloud-land.ts';
import { BRIGHT, lawOf, madeList, madeSheet, onOld, painted, type MadeSheet, type MadeWorld } from './made';
import { PAINTED, PAINT_UM } from './paint';
import { add, clamp, cross, len, sat, scale, unit } from './noise';
import { HALF, DIRECTIONS, bounds, packShares, type Page } from './pack';
import type { V3 } from '../light';
import type { Sheet } from './relief';

/** Rings about the page, by levels coarser: ground at 2.5, 10, 40, 160 and 640 texels is read a quarter as wide as it is far. */
const RINGS = [0, 1, 3, 5, 7], WAYS = 10;
/** The most a slope and its soil may be rough: the old maker's. */
const ROUGHEST = 0.5;

export function madePage(m: MadeWorld, face: number, level: number, i: number, j: number): Page {
  if (painted(m)) return cloudPage(m, face, level, i, j);
  const R = m.old.R, texel = texelM(R, level), W = STORE + 2, x0 = i * CELLS - 2, y0 = j * CELLS - 2, s = madeSheet(m, face, level, x0, y0, W, W), K = madeList(m).length, n = STORE * STORE, hot = lawOf({ made: m.kind }).hot > 0;
  const page: Page = { height: new Float32Array(n * 2), share: new Uint8Array(n * 4), state: new Uint8Array(n * 4), cover: new Uint8Array(n * 4), horizon: new Int8Array(HALF * HALF * DIRECTIONS),
    ...bounds(R, face, level, i, j, (x, y) => s.h[(y + 2) * W + x + 2]!), names: [0, 1, 2, 3, 4], rest: new Float32Array(K) };
  const hidden = closed(m, face, level, i, j, s), shares = new Float64Array(n * K), sum = new Float64Array(K), alb = new Float64Array(K - 1), at = (x: number, y: number) => direction(face, nodeAt(level, x0 + x), nodeAt(level, y0 + y));
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    const o = (y + 1) * W + x + 1, k = y * STORE + x, d = onOld(at(x + 1, y + 1)), ch = s.c.subarray(o * CHANNELS, (o + 1) * CHANNELS), e = tangent(s, at, R, x + 1, y + 1);
    alb.fill(0);
    const g = m.colour!.ground(scale(d, R + s.h[o]!), d, s.h[o]!, len(e), ch, texel, alb), spread = Math.min(s.lost[o]! + g.rough, ROUGHEST);
    let dark = 1;
    for (let q = 0; q < K - 1; q++) { const v = Math.max(alb[q]!, 0) / BRIGHT; shares[k * K + q] = v; sum[q]! += v; dark -= v; }
    shares[k * K + K - 1] = Math.max(dark, 0); sum[K - 1]! += Math.max(dark, 0);
    page.height[2 * k] = s.h[o]! - page.midM; page.height[2 * k + 1] = spread;
    page.state[4 * k] = 255; page.state[4 * k + 1] = Math.round(255 * hidden[k]!);
    if (hot) {
      const own = ch[C.c]! < 5.9;
      page.height[2 * k + 1] = own ? crustT(10 ** ch[C.c]!, ch[C.a]!) : ch[C.a]!; page.state[4 * k + 2] = own ? Math.round(255 * Math.sqrt(sat(ch[C.b]!))) : 0;
      page.cover[4 * k] = Math.round(255 * Math.sqrt(spread));
    }
  }
  packShares(page, shares, sum);
  return page;
}

/** The land under the old clouds: heights of its maker with the grain that the cloud program gave the coast. */
export function cloudSheet(m: MadeWorld, face: number, level: number, x0: number, y0: number, nx: number, ny: number): MadeSheet & { grain: Float32Array } {
  const s = madeSheet(m, face, level, x0, y0, nx, ny), R = m.old.R, foot = texelM(R, level) / 1e3, grain = new Float32Array(2 * nx * ny);
  for (let o = 0; o < nx * ny; o++) { const g = grains(onOld(direction(face, nodeAt(level, x0 + o % nx), nodeAt(level, y0 + Math.floor(o / nx)))), R / 1e3, foot); grain.set(g, 2 * o); s.h[o]! += coastal(s.map[o]!, g[0]); }
  return { ...s, grain };
}
/** Its pages: three colours without any light in them, by the law of the cloud program's own ground. On a living planet state.y and z are what living/relief.ts says. */
function cloudPage(m: MadeWorld, face: number, level: number, i: number, j: number): Page {
  const R = m.old.R, W = STORE + 2, s = cloudSheet(m, face, level, i * CELLS - 2, j * CELLS - 2, W, W), n = STORE * STORE, CH = m.channels, hidden = closed(m, face, level, i, j, s);
  const page: Page = { height: new Float32Array(n * 2), share: new Uint8Array(n * 4), state: new Uint8Array(n * 4), cover: new Uint8Array(n * 4), horizon: new Int8Array(HALF * HALF * DIRECTIONS),
    ...bounds(R, face, level, i, j, (x, y) => s.h[(y + 2) * W + x + 2]!), names: [PAINTED, 0, 0, 0, 0], rest: new Float32Array(8) };
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    const o = (y + 1) * W + x + 1, k = y * STORE + x, sent = groundSent(s.h[o]!, s.c[o * CH + C.a]!, s.c[o * CH + C.b]!, s.grain[2 * o]!, s.grain[2 * o + 1]!, PAINT_UM);
    for (let c = 0; c < 3; c++) page.share[4 * k + c] = Math.round(255 * Math.sqrt(sat(sent[c]!)));
    page.height[2 * k] = s.h[o]! - page.midM; page.height[2 * k + 1] = Math.min(s.lost[o]!, ROUGHEST);
    // How much of it is river: a share (living/relief.ts, LivingSheet.water).
    page.state[4 * k] = 255; page.state[4 * k + 2] = Math.round(255 * 0.5 * sat(s.c[o * CH + C.c]!)); page.state[4 * k + 3] = Math.round(255 * hidden[k]!);
  }
  return page;
}

/** The way the ground rises, as long as the tangent of the slope: between the nodes on each side. */
function tangent(s: Sheet, at: (x: number, y: number) => V3, R: number, x: number, y: number): V3 {
  const p = (a: number, b: number) => scale(at(a, b), R), h = (a: number, b: number) => s.h[b * s.nx + a]!;
  const along = add(p(x + 1, y), scale(p(x - 1, y), -1)), across = add(p(x, y + 1), scale(p(x, y - 1), -1)), a = len(along), b = len(across), c = (along[0] * across[0] + along[1] * across[1] + along[2] * across[2]) / (a * b);
  const u = (h(x + 1, y) - h(x - 1, y)) / a, v = (h(x, y + 1) - h(x, y - 1)) / b;
  return add(scale(along, (u - c * v) / (a * (1 - c * c))), scale(across, (v - c * u) / (b * (1 - c * c))));
}
/** Share of the sky over each slope that ground hides, weighed by the cosine: `Scene.open` in ten ways, the mean of the turns the old picture took by chance. */
function closed(m: MadeWorld, face: number, level: number, i: number, j: number, own: Sheet): Float32Array {
  const R = m.old.R, texel = texelM(R, level), out = new Float32Array(STORE * STORE), at = (x: number, y: number) => direction(face, nodeAt(level, own.x0 + x), nodeAt(level, own.y0 + y)), half = CELLS / 2 * 2 ** level, seen = 640 * 1.8;
  const sheet = painted(m) ? cloudSheet : madeSheet, rings = RINGS.map(k => {
    const q = Math.min(k, level), a = 2 ** q;
    if (!q && !k) return { s: own, a: 1 };
    // As far as a ring is asked for, and no farther than half a face past the page.
    const far = Math.min(Math.min(seen, 2.5 * 4 ** (RINGS.indexOf(k)) * 1.8), CELLS / 2 * 2 ** level) / a, X0 = Math.floor(i * CELLS / a - far) - 1, Y0 = Math.floor(j * CELLS / a - far) - 1;
    return { s: sheet(m, face, level - q, X0, Y0, Math.ceil((i + 1) * CELLS / a + far) + 2 - X0, Math.ceil((j + 1) * CELLS / a + far) + 2 - Y0), a };
  });
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    const o = (y + 1) * own.nx + x + 1, u = at(x + 1, y + 1), n = unit(add(u, scale(tangent(own, at, R, x + 1, y + 1), -1))), p = scale(u, R + own.h[o]!), e = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n)), f = cross(n, e);
    let sky = 0;
    for (let k = 0; k < WAYS; k++) {
      const c = Math.cos(k * 2 * Math.PI / WAYS), z = Math.sin(k * 2 * Math.PI / WAYS); let hi = 0;
      for (let q = 0, t = 2.5 * texel; q < 5; q++, t *= 4) {
        const v: V3 = [p[0] + t * (c * e[0] + z * f[0]), p[1] + t * (c * e[1] + z * f[1]), p[2] + t * (c * e[2] + z * f[2])], a = face >> 1, front = v[a]! * (face & 1 ? -1 : 1);
        if (front <= 0.2 * R) break;
        const { s, a: step } = rings[q]!, X = clamp((v[(a + 1) % 3]! / front + 1) * half / step - s.x0, 0, s.nx - 1.0001), Y = clamp((v[(a + 2) % 3]! / front + 1) * half / step - s.y0, 0, s.ny - 1.0001), I = Math.floor(X), J = Math.floor(Y), g = X - I, h = Y - J, b = J * s.nx + I;
        const up = (s.h[b]! * (1 - g) + s.h[b + 1]! * g) * (1 - h) + (s.h[b + s.nx]! * (1 - g) + s.h[b + s.nx + 1]! * g) * h - (len(v) - R);
        if (up > 0) hi = Math.max(hi, up / Math.hypot(up, t));
      }
      sky += 1 - hi * hi;
    }
    out[(y) * STORE + x] = sat(1 - sky / WAYS);
  }
  return out;
}
