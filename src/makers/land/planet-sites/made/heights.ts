import { gridSteps } from './sheet';
import { quantizeShares } from '../land/pack';
import { soilMixture, soilNames } from './soils';
import { siteGrid } from './site-grid';
import { slopes, tangent } from '../land/ground/tangent';
import { HEIGHT_CHANNELS } from '../../surfaces/relief/height.ts';
import { grownGlobe, lavaGlobe, lavaPlace, nearBy, type WorldKind } from '../../terrain/planet-lava/globe.ts';
import { LAVA_SOILS } from '../../terrain/planet-lava/soils';
import { recordedSite, type SiteMaker, type Painting as Painting1 } from '../../terrain/site.ts';
import { GEO, geoSheet } from '../../terrain/geology';
import { direction, nodeAt, texelM } from '../../../../core/math/geometry/cube';
import { coastal, grains, groundSent } from '../../terrain/cloud-ground/index.ts';
import { geologyOf, lawOf, madeSheet, painted, type MadeWorld } from './index';
import { siteOf } from '../site-place';
import { PAINT_UM } from '../land/paint';
import { sat, scale } from '../../terrain/noise';
import type { Sheet } from '../land/ground/relief';

export interface Painting extends Sheet { soilNames?: readonly string[]; soils?: Uint8Array; sent: Float32Array; matte?: Float32Array; wet?: Float32Array; warm?: Float32Array; second?: Float32Array; crack?: Float32Array; lamp?: Float32Array }
type Painter = (m: MadeWorld, face: number, level: number, x0: number, y0: number, nx: number, ny: number) => Painting;
const each = (face: number, level: number, x0: number, y0: number, nx: number, o: number) => direction(face, nodeAt(level, x0 + o % nx), nodeAt(level, y0 + Math.floor(o / nx)));
const plain = (x0: number, y0: number, nx: number, ny: number, h = new Float64Array(nx * ny)): Sheet => { const none = new Float32Array(0); return { x0, y0, nx, ny, h, lost: new Float32Array(nx * ny), age: none, fresh: none, held: none, wake: none, rubble: none, m: new Float64Array(0) }; };

const clouded: Painter = (m, face, level, x0, y0, nx, ny) => {
  const s = madeSheet(m, face, level, x0, y0, nx, ny), n = nx * ny, CH = m.channels, foot = texelM(m.old.R, level) / 1e3, sent = new Float32Array(3 * n), second = new Float32Array(n);
  for (let o = 0; o < n; o++) {
    const g = grains(each(face, level, x0, y0, nx, o), m.old.R / 1e3, foot), h = s.h[o]! += coastal(s.map[o]!, g[0]);
    sent.set(groundSent(h, s.c[o * CH + HEIGHT_CHANNELS.a]!, s.c[o * CH + HEIGHT_CHANNELS.b]!, g[0], g[1], PAINT_UM), 3 * o); second[o] = 0.5 * sat(s.c[o * CH + HEIGHT_CHANNELS.c]!);
  }
  return { ...s, sent, second };
};
const settled: Painter = (m, face, level, x0, y0, nx, ny) => {
  const s = madeSheet(m, face, level, x0, y0, nx, ny), n = nx * ny, CH = m.channels, R = m.old.R, fp = texelM(R, level), sent = new Float32Array(3 * n), second = new Float32Array(n), alb = new Float64Array(3);
  const mix = soilMixture(m.colour!.mats);
  const soils = new Uint8Array(soilNames.length * n);
  const slope = slopes(s, face, level, R, () => madeSheet(m, face, level, x0 - 1, y0 - 1, nx + 2, ny + 2));
  for (let o = 0; o < n; o++) {
    const x = o % nx, y = Math.floor(o / nx), d = each(face, level, x0, y0, nx, o), ch = s.c.subarray(o * CH, (o + 1) * CH); second[o] = 0.5 * sat(ch[HEIGHT_CHANNELS.c]!); ch[HEIGHT_CHANNELS.c] = 0;
    const g = m.colour!.ground(scale(d, R + s.h[o]!), d, s.h[o]!, slope(x, y), ch, fp, alb, mix.cover);
    sent.set(alb, 3 * o);
    s.lost[o]! += g.rough;
    quantizeShares(mix.shares, 0, soils, soilNames.length * o, soilNames.length);
  }
  return { ...s, sent, second, soils };
};
const ways = (face: number, level: number, x0: number, y0: number, nx: number, ny: number) => { const out = new Float64Array(3 * nx * ny); for (let o = 0; o < nx * ny; o++) out.set(each(face, level, x0, y0, nx, o), 3 * o); return out; };
const geology: Painter = (m, face, level, x0, y0, nx, ny) => {
  const s = plain(x0, y0, nx, ny), n = nx * ny, a = geoSheet(geologyOf(m)!, ways(face, level, x0, y0, nx, ny), nx, ny, texelM(m.old.R, level)), hot = lawOf({ made: m.kind }).hot !== 0, sent = new Float32Array(3 * n), warm = new Float32Array(n), second = new Float32Array(n), crack = new Float32Array(n);
  for (let o = 0; o < n; o++) {
    const q = o * GEO.all, water = a[q + GEO.water]!, deep = a[q + GEO.deep]!, h = s.h[o] = a[q]!;
    sent.set(a.subarray(q + GEO.sent, q + GEO.sent + 3), 3 * o); warm[o] = a[q + GEO.warm]!; crack[o] = a[q + GEO.crack]!;
    second[o] = hot ? Math.sqrt(sat(a[q + GEO.melt]!)) : water <= 0 || h <= 0.05 ? 0 : deep > 0 ? 0.5 + 0.5 * Math.sqrt(sat(deep / 60)) : 0.5 * sat(water);
  }
  return { ...s, sent, warm, second, crack };
};
const globeOf = (m: MadeWorld) => typeof m.kind === 'object' && 'grown' in m.kind ? grownGlobe(m.kind.grown as 'io' | 'magma', m.seed!, m.kind.star, m.kind.axis) : lavaGlobe(m.kind as WorldKind);
const lava: Painter = (m, face, level, x0, y0, nx, ny) => {
  const s = plain(x0, y0, nx, ny), n = nx * ny, px = texelM(m.old.R, level) / m.old.R, sent = new Float32Array(3 * n), warm = new Float32Array(n), second = new Float32Array(n);
  const mid = each(face, level, x0, y0, nx, Math.floor(ny / 2) * nx + Math.floor(nx / 2)), reach = Math.max(...[0, nx - 1, (ny - 1) * nx, ny * nx - 1].map(o => { const d = each(face, level, x0, y0, nx, o); return Math.hypot(d[0] - mid[0], d[1] - mid[1], d[2] - mid[2]); })), law = nearBy(globeOf(m), mid, 1.2 * reach * m.old.R + 1);
  const soilNames = LAVA_SOILS[law.kind], width = soilNames.length, soils = new Uint8Array(width * n), shares = new Float32Array(width);
  for (let o = 0; o < n; o++) { const q = lavaPlace(law, each(face, level, x0, y0, nx, o), px); s.h[o] = q.h; sent.set([q.r, q.g, q.b], 3 * o); warm[o] = q.T; second[o] = Math.sqrt(sat(q.cl / CLOUD_DEEP));
    let whole = 0; for (let i = 0; i < width; i++) whole += q.soils[i]!;
    for (let i = 0; i < width; i++) shares[i] = q.soils[i]! / whole;
    quantizeShares(shares, 0, soils, width * o, width); }
  return { ...s, sent, warm, second, soils, soilNames };
};
const CLOUD_DEEP = 2.5;
function dressedPainting(dressed: NonNullable<SiteMaker['dressed']>, flat: SiteMaker['flat'], R: number, face: number, level: number, x0: number, y0: number, nx: number, ny: number): Painting {
  const n = nx * ny, sent = new Float32Array(3 * n).fill(0.2), matte = new Float32Array(n).fill(1), lost = new Float32Array(n), wet = new Float32Array(n);
  const one: Painting1 = { sent: new Float64Array(3), rough: 0, soil: false };
  const height = (x: number, y: number, fp: number) => dressed(x, y, fp, one);
  const { h } = siteGrid({ flat, height }, R, face, level, x0, y0, nx, ny, 1, 1, o => {
    sent.set(one.sent, 3 * o);
    lost[o] = one.rough;
    matte[o] = one.matte ?? 1;
    wet[o] = one.wet ?? 0;
  });
  return { ...plain(x0, y0, nx, ny, h), lost, sent, matte, wet };
}
export function groundPainting(m: MadeWorld, face: number, level: number, x0: number, y0: number, nx: number, ny: number): Painting | undefined {
  if (!painted(m)) return undefined;
  const site = siteOf(m), q = site && recordedSite(site.site, PAINT_UM);
  if (q?.dressed) return dressedPainting(q.dressed, q.flat, m.old.R, face, level, x0, y0, nx, ny);
  return painterOf(m)(m, face, level, x0, y0, nx, ny);
}
export function sitePainting(m: MadeWorld, face: number, level: number, x0: number, y0: number, nx: number, ny: number, stride = 1): Painting {
  const site = siteOf(m)!;
  const q = recordedSite(site.site, PAINT_UM), R = m.old.R, n = nx * ny;
  const soils = q.soils && new Uint8Array(q.soils.names.length * n);
  const bed = { flat: q.flat, height: q.bed ?? q.height };
  const grid = siteGrid(bed, R, face, level, x0, y0, nx, ny, stride, 1);
  const s = plain(x0, y0, nx, ny, grid.h), fp = grid.cellM;
  const slope = stride > 1
    ? (x: number, y: number) => {
      const local = siteGrid(bed, R, face, level, x0 + x * stride - 1, y0 + y * stride - 1, 3, 3);
      return Math.hypot(...tangent(local, local.at, R, 1, 1));
    }
    : slopes(s, face, level, R, () => siteGrid(bed, R, face, level, x0 - 1, y0 - 1, nx + 2, ny + 2));
  const sent = new Float32Array(3 * n), second = new Float32Array(n), crack = new Float32Array(n);
  const warm = new Float32Array(n), lamp = new Float32Array(3 * n), one: Painting1 = { sent: new Float64Array(3), rough: 0, soil: false };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const o = y * nx + x, [X, Y, here] = grid.flat(x, y);
    if (!here) { sent.fill(0.2, 3 * o, 3 * o + 3); continue; }
    if (stride > 1 && !soils && !site.hot) {
      if (!site.wet) continue;
      if (q.waterShare) {
        second[o] = 0.5 * sat(q.waterShare(X, Y, fp));
        continue;
      }
    }
    q.paint(X, Y, s.h[o]!, slope(x, y), fp, one);
    if (soils && q.soils) quantizeShares(q.soils.sample(), 0, soils, o * q.soils.names.length, q.soils.names.length);
    sent.set(one.sent, 3 * o); s.lost[o] = one.rough; warm[o] = one.warm ?? 0; second[o] = site.hot ? one.open === undefined ? Number(warm[o]! > 500) : Math.sqrt(one.open) : 0.5 * sat(one.water ?? 0); crack[o] = sat(one.closed ?? 0); if (one.lamp) lamp.set([one.lamp.much, one.lamp.heat, one.gloss ?? 0], 3 * o);
  }
  return { ...s, sent, second, crack, warm, lamp, soils, soilNames: q.soils?.names };
}
const painterOf = (m: MadeWorld): Painter => siteOf(m) ? sitePainting : geologyOf(m) ? geology : m.kind === 'first-earth' ? clouded : m.kind === 'earth' ? settled : lava;
export function* madeHeightSteps(m: MadeWorld, face: number, level: number, x0: number, y0: number, nx: number, ny: number, horizon: boolean): Generator<void, Sheet> {
  if (!painted(m)) return yield* gridSteps(m, face, level, x0, y0, nx, ny, horizon);
  return painterOf(m)(m, face, level, x0, y0, nx, ny);
}
