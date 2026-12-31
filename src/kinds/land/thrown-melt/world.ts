import { kelvinOf, LAMP, lampOf } from '../../../makers/land/terrain/lava-places/heat';
import { lavaPlace } from '../../../makers/land/terrain/lava-places/place';
import { clots } from '../../../makers/land/terrain/lava-places/fountain';
import { cool, glowTable } from '../../../makers/land/terrain/planet-lava/thermal';
import { throwing } from '../../../makers/land/terrain/lava-places/throwing';
import { worldKind } from '../../../engine/run/things/kind';
import type { Made } from '../../../makers/shared/records/things';
import type { Vector3 } from '../../../core/physics/matter/types';
import { faceOf } from '../../../core/math/geometry/cube';
import { siteOf, TURN, there } from '../../../makers/land/planet-sites/site-place';
import { seededClotData, seededMeltsInCell, type SeededMelt } from './seeded';

type Kelvin = number;
type Metres = number;

export interface NamedMelt { site: string; bolts: boolean; count: number; wide: number; mid: Vector3; half: Vector3; kelvin: Kelvin; share: number }
export type Melt = NamedMelt | SeededMelt;
export const isSeededMelt = (melt: Melt): melt is SeededMelt => 'kind' in melt && melt.kind === 'seeded';
export const WORDS = 6;
const WIDE_M = 0.12;
export const FAR: Metres = 64, WIDEST: Metres = 4;
const STROKE_S = 0.02;
export const JET = 'jet';
let jet: Float32Array | null = null;
const list = (site: string, bolts: boolean): Float32Array => { if (site === JET) return bolts ? new Float32Array(0) : jet ??= clots([{ x: 0, y: 0, z: 0, height: 8, share: 1, tilt: [0, 0] }], 600, 2, cool(), glowTable(), { seed: 9 }); const s = lavaPlace(site).scene; return bolts ? s.bolts ?? new Float32Array(0) : s.clots; };
const shutter = (site: string, bolts: boolean): number => bolts ? STROKE_S : site === JET ? 1 / 30 : lavaPlace(site).scene.shutter;
const glows = (d: Float32Array, o: number) => { const q = lampOf(d.subarray(o + 7, o + 10), 1); return { heat: q.heat, much: q.much, kelvin: kelvinOf(q.heat, 1), share: Math.exp(LAMP[1].low + LAMP[1].span * q.much) }; };

export function meltsOf(site: string): NamedMelt[] {
  return [false, true].flatMap(bolts => {
    const d = list(site, bolts), n = d.length / 10; if (!n) return [];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], open = shutter(site, bolts); let wide = 0, share = 0, warm = 0, area = 0;
    for (let q = 0; q < d.length; q += 10) {
      const r = d[q + 6]!, g = glows(d, q), w = r * r; if (r > WIDE_M) wide++; area += w; warm += w * g.kelvin; share += w * g.share;
      for (let a = 0; a < 3; a++) { const x = d[q + a]!, y = x + d[q + 3 + a]! * open; lo[a] = Math.min(lo[a]!, Math.min(x, y) - 2 * r); hi[a] = Math.max(hi[a]!, Math.max(x, y) + 2 * r); }
    }
    return [{
      site,
      bolts,
      count: n,
      wide,
      mid: [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, (lo[2]! + hi[2]!) / 2],
      half: [(hi[0]! - lo[0]!) / 2, (hi[1]! - lo[1]!) / 2, (hi[2]! - lo[2]!) / 2],
      kelvin: warm / area,
      share: share / area,
    }];
  });
}
export function streaks(m: Melt): Made {
  const d = isSeededMelt(m) ? seededClotData(m.spec) : list(m.site, m.bolts);
  const open = isSeededMelt(m) ? m.spec.shutterS : shutter(m.site, m.bolts);
  const words = new Uint32Array(m.count * WORDS), f = new Float32Array(words.buffer), v = new DataView(words.buffer), index = new Uint32Array(6 * (m.count + m.wide)); let at = 0;
  for (let k = 0; k < m.count; k++) {
    const o = 10 * k, w = WORDS * k, r = d[o + 6]!, g = glows(d, o);
    for (let a = 0; a < 3; a++) { f[w + a] = d[o + a]! - m.mid[a]!; v.setInt16(4 * (w + 3) + 2 * a, Math.round(Math.max(-1, Math.min(1, d[o + 3 + a]! * open / FAR)) * 32767), true); }
    v.setUint16(4 * (w + 4) + 2, Math.round(Math.min(r / WIDEST, 1) * 65535), true); v.setUint16(4 * (w + 5), Math.round(65535 * g.heat), true); v.setUint16(4 * (w + 5) + 2, Math.round(65535 * g.much), true);
    for (const c of r > WIDE_M ? [8, 9, 10, 8, 10, 11, 8, 11, 12, 8, 12, 13] : [0, 1, 2, 0, 2, 3]) index[at++] = 16 * k + c;
  }
  return { index, words };
}
export const item = (n: number, frame: string, m: NamedMelt) => ({ n, place: { frame, offset: [...there({ R: lavaPlace(m.site).R, from: [0, 0] }, ...m.mid)] as [number, number, number], turn: TURN }, data: m });

export const thrownMelt = worldKind({
  id: 'thrown-melt',
  under: ['body'],
  wanted: s => s.spheres.some(x => {
    const m = x.land?.made && siteOf(x.land.made);
    if (m && throwing(m.site)) return true;
    return !!(x.land && !x.land.small && !x.land.made && ((x.land.inside ?? 0) > 0.35 || x.land.planet?.tectonics));
  }) ? {} : null,
  place: {
    layers: [{ cellM: 2000, reachM: 20000 }],
    *items(ctx, cell) {
      const made = ctx.body?.land?.made, site = made && siteOf(made);
      if (site && throwing(site.site)) {
        const n = 2 ** cell.level;
        for (const [k, m] of meltsOf(site.site).entries()) { const it = item(k, cell.frame, m), a = faceOf(it.place.offset); if (a.face === cell.at[0] && Math.floor((a.u + 1) / 2 * n) === cell.at[1] && Math.floor((a.v + 1) / 2 * n) === cell.at[2]) yield it; }
        return;
      }
      yield* seededMeltsInCell(ctx, cell);
    },
  },
  reachM: i => Math.hypot(...i.data.half),
  levels: [
    { error: (m: Melt) => ({ lengthM: 0.2 * Math.hypot(...m.half), light: 0.9 }), corners: 6 * 64, bytes: () => 0 },
    { error: () => ({ lengthM: 0.01, light: 0.01 }), needs: { job: 'streaks' }, bytes: (m: Melt) => m.count * (4 * WORDS + 24) + m.wide * 24 },
  ],
  row: { fixed: { half: 'vec3f', kelvin: 'f32', share: 'f32' } },
  fixed: (m: Melt) => ({ half: m.half, kelvin: m.kelvin, share: m.share }),
  jobs: { streaks: { estimateMs: 400, keep: 'melt-1', run: (m: Melt) => streaks(m) } },
});
