/**
 * Melt in the air over an old lava place, and lightning in its ash (land-makers/lava-places: fountain.ts; planet-lava/scene-ash.ts, stroke): each clot a short streak, as long as it
 * flies while the old picture's shutter was open, at its own size and heat.
 */
import { kelvinOf, LAMP, lampOf } from '../../land-makers/lava-places/heat';
import { lavaPlace } from '../../land-makers/lava-places/place';
import { clots } from '../../land-makers/lava-places/fountain';
import { cool, glowTable } from '../../land-makers/planet-lava/thermal';
import { throwing } from '../../land-makers/lava-places/throwing';
import { kind, type Made } from '../../engine/kind';
import { substance } from '../../engine/matter/substances';
import type { V3 } from '../../engine/matter/types';
import { faceOf } from '../../photometric/body/land/cube';
import { siteOf } from '../../photometric/body/land/made';
import { TURN, there } from '../hanging-rock/index';
import wgsl from './melt.wgsl?raw';

/** One cloud of clots: where its middle is on the place's plane, m; half the box round it; how many, and how many of them are wide; the mean of their heat, K, and of their share of a black body's light. */
export interface Melt { site: string; bolts: boolean; count: number; wide: number; mid: V3; half: V3; kelvin: number; share: number }
export const WORDS = 6;
/** Wider than this, m, a clot is drawn with six corners. */
const WIDE = 0.12;
/** Farthest a clot can go in one picture, m, and the widest one: what the words can say. */
const FAR = 64, WIDEST = 4;
/** Seconds the old picture had its strokes fly, which are written as their length over this. */
const STROKE = 0.02;
/** One jet by itself, 8 m high, for scenes and tests; every other name is a lava place. */
export const JET = 'jet';
let jet: Float32Array | null = null;
const list = (site: string, bolts: boolean): Float32Array => { if (site === JET) return bolts ? new Float32Array(0) : jet ??= clots([{ x: 0, y: 0, z: 0, height: 8, share: 1, tilt: [0, 0] }], 600, 2, cool(), glowTable(), { seed: 9 }); const s = lavaPlace(site).scene; return bolts ? s.bolts ?? new Float32Array(0) : s.clots; };
const shutter = (site: string, bolts: boolean): number => bolts ? STROKE : site === JET ? 1 / 30 : lavaPlace(site).scene.shutter;
const glows = (d: Float32Array, o: number) => { const q = lampOf(d.subarray(o + 7, o + 10), 1); return { heat: q.heat, much: q.much, kelvin: kelvinOf(q.heat, 1), share: Math.exp(LAMP[1].low + LAMP[1].span * q.much) }; };

export function meltsOf(site: string): Melt[] {
  return [false, true].flatMap(bolts => {
    const d = list(site, bolts), n = d.length / 10; if (!n) return [];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], open = shutter(site, bolts); let wide = 0, share = 0, warm = 0, area = 0;
    for (let q = 0; q < d.length; q += 10) {
      const r = d[q + 6]!, g = glows(d, q), w = r * r; if (r > WIDE) wide++; area += w; warm += w * g.kelvin; share += w * g.share;
      for (let a = 0; a < 3; a++) { const x = d[q + a]!, y = x + d[q + 3 + a]! * open; lo[a] = Math.min(lo[a]!, Math.min(x, y) - 2 * r); hi[a] = Math.max(hi[a]!, Math.max(x, y) + 2 * r); }
    }
    return [{ site, bolts, count: n, wide, mid: lo.map((x, a) => (x + hi[a]!) / 2) as unknown as V3, half: lo.map((x, a) => (hi[a]! - x) / 2) as unknown as V3, kelvin: warm / area, share: share / area }];
  });
}
/** Six words a clot: its place from the middle; how far it flies and how wide it is; its heat and share. */
export function streaks(m: Melt): Made {
  const d = list(m.site, m.bolts), open = shutter(m.site, m.bolts), words = new Uint32Array(m.count * WORDS), f = new Float32Array(words.buffer), v = new DataView(words.buffer), index = new Uint32Array(6 * (m.count + m.wide)); let at = 0;
  for (let k = 0; k < m.count; k++) {
    const o = 10 * k, w = WORDS * k, r = d[o + 6]!, g = glows(d, o);
    for (let a = 0; a < 3; a++) { f[w + a] = d[o + a]! - m.mid[a]!; v.setInt16(4 * (w + 3) + 2 * a, Math.round(Math.max(-1, Math.min(1, d[o + 3 + a]! * open / FAR)) * 32767), true); }
    v.setUint16(4 * (w + 4) + 2, Math.round(Math.min(r / WIDEST, 1) * 65535), true); v.setUint16(4 * (w + 5), Math.round(65535 * g.heat), true); v.setUint16(4 * (w + 5) + 2, Math.round(65535 * g.much), true);
    for (const c of r > WIDE ? [8, 9, 10, 8, 10, 11, 8, 11, 12, 8, 12, 13] : [0, 1, 2, 0, 2, 3]) index[at++] = 16 * k + c;
  }
  return { index, words };
}
export const item = (n: number, frame: string, m: Melt) => ({ n, place: { frame, offset: [...there({ R: lavaPlace(m.site).R, from: [0, 0] }, ...m.mid)] as [number, number, number], turn: TURN }, data: m });

export const thrownMelt = kind({
  id: 'thrown-melt',
  under: ['body'],
  wanted: s => s.spheres.some(x => { const m = x.land?.made && siteOf(x.land.made); return !!m && throwing(m.site); }) ? {} : null,
  place: {
    layers: [{ cellM: 2000, reachM: 20000 }],
    *items(ctx, cell) {
      const made = ctx.body?.land?.made, site = made && siteOf(made); if (!site || !throwing(site.site)) return;
      const n = 2 ** cell.level;
      for (const [k, m] of meltsOf(site.site).entries()) { const it = item(k, cell.frame, m), a = faceOf(it.place.offset); if (a.face === cell.at[0] && Math.floor((a.u + 1) / 2 * n) === cell.at[1] && Math.floor((a.v + 1) / 2 * n) === cell.at[2]) yield it; }
    },
  },
  reachM: i => Math.hypot(...i.data.half),
  levels: [
    // Until the clots are there: a few in their box.
    { error: (m: Melt) => ({ lengthM: 0.2 * Math.hypot(...m.half), light: 0.9 }), corners: 6 * 64, bytes: () => 0 },
    { error: () => ({ lengthM: 0.01, light: 0.01 }), needs: { job: 'streaks' }, bytes: (m: Melt) => m.count * (4 * WORDS + 24) + m.wide * 24 },
  ],
  row: { fixed: { half: 'vec3f', kelvin: 'f32', share: 'f32' } },
  fixed: (m: Melt) => ({ half: m.half, kelvin: m.kelvin, share: m.share }),
  jobs: { streaks: { estimateMs: 400, run: (m: Melt) => streaks(m) } },
  gpu: { wgsl: `const MELT_DARK = ${substance('maker dark')}u;\nconst MELT_LOW = ${LAMP[1].low}.0;\nconst MELT_SPAN = ${LAMP[1].span}.0;\nconst MELT_FAR = ${FAR}.0;\nconst MELT_WIDEST = ${WIDEST}.0;\n${wgsl}` },
});
