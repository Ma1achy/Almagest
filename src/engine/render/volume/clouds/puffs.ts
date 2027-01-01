import { add, dot, len, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import { seconds, steps, type Moment } from '../../../../universe/time/clock';
import { eastNorth } from '../../../../core/physics/frames/stand';
import type { VolumeBoundRecord } from '../march';
import { PUFF_ROUND, CLOCK_TURN_S, puffRadius, puffShown, puffThick } from './puffs.twin';
import { compactBillows, COMPACT_BILLOW_SIDE } from './dense';
import { packSkyVolumeBound, type CloudPuffInput } from './pack';

// source: src/engine/render/volume/clouds/puffs.wgsl, seconds after which a puff is no longer seen
export const PUFF_LASTS_S = 25.2;
export interface Born { readonly bornS: number; readonly atM: Vector3; readonly drift: Vector3; readonly grow: number; readonly wideM: number; readonly stuff: number; readonly longM: number }
export const cloudClock = (moment: Moment): number => seconds(moment % steps(CLOCK_TURN_S));

export interface Puff { readonly atM: Vector3; readonly radiusM: number; readonly lossPerM: number }
export function puffAt({ bornS, atM, drift, grow, wideM, stuff, longM }: Born, nowS: number): Puff | undefined {
  const ageS = nowS - bornS, shown = puffShown(ageS), radiusM = puffRadius(ageS, wideM, grow);
  return shown > 0 ? { atM: add(atM, drift, radiusM), radiusM, lossPerM: puffThick(radiusM, stuff, longM) * shown } : undefined;
}

const BINS_MOST = 512, ROW_WORDS = 12;
function sorted(born: readonly Born[], untilS: number, cellKm: number, radiusKm: number, turned: (v: Vector3) => Vector3, up: Vector3): CloudPuffInput {
  const at = born.map(({ atM }) => turned(sub(scale(atM, 1e-3), scale(up, radiusKm)) as Vector3)), from = at[0]!, chord = sub(at.at(-1)!, from);
  const along: Vector3 = len(chord) > 0 ? unit(chord) : [0, 0, 1];
  const reach = born.map(({ bornS, wideM, grow, drift, longM }) => {
    const widest = puffRadius(Math.min(untilS - bornS, PUFF_LASTS_S), wideM, grow) / 1000, wide = Math.max(widest, 1.25 * cellKm), off = len(drift) * widest;
    return { aside: PUFF_ROUND * wide + off, along: PUFF_ROUND * Math.max(wide, longM / 1000) + off };
  });
  const places = at.map(p => dot(sub(p, from), along)), least = Math.min(...places.map((s, i) => s - reach[i]!.along)), most = Math.max(...places.map((s, i) => s + reach[i]!.along));
  const bins = Math.min(BINS_MOST, Math.max(1, Math.ceil((most - least) / (4 * cellKm)))), binKm = (most - least) / bins, start = add(from, along, least);
  const rows = born.map((one, i) => { const s = places[i]! - least, aside = sub(sub(at[i]!, start), scale(along, s)) as Vector3; return { one, at: at[i]!, s, aside, reach: reach[i]! }; }).sort((a, b) => a.one.bornS - b.one.bornS);
  const middles = Array.from({ length: bins }, () => ({ sum: [0, 0, 0] as Vector3, many: 0 }));
  const over = ({ s, reach: { along: far } }: typeof rows[number], each: (b: number) => void) => { for (let b = Math.max(0, Math.floor((s - far) / binKm)); b <= Math.min(bins - 1, Math.floor((s + far) / binKm)); b++) each(b); };
  for (const row of rows) over(row, b => { const held = middles[b]!; held.sum = add(held.sum, row.aside) as Vector3; held.many++; });
  const held = middles.flatMap(({ sum, many }, b) => many ? [{ b, aside: scale(sum, 1 / many) as Vector3 }] : []);
  const asides = middles.map((_, b) => { const after = Math.max(held.findIndex(one => one.b >= b), 0), to = held[after]!, before = held[Math.max(after - 1, 0)]!, share = to.b > before.b ? Math.min(Math.max((b - before.b) / (to.b - before.b), 0), 1) : 0; return b > to.b ? to.aside : add(scale(before.aside, 1 - share), to.aside, share) as Vector3; });
  const shift = Math.min(0.8, asides.reduce((top, aside, b) => b ? Math.max(top, len(sub(aside, asides[b - 1]!)) / binKm) : 0, 0));
  const fields = new Float32Array(Math.ceil(bins * 6 / 4) * 4 + ROW_WORDS * born.length), rowsAt = fields.length - ROW_WORDS * born.length, wide = new Float64Array(bins);
  rows.forEach((row, n) => {
    const { bornS, drift, grow, wideM, stuff, longM } = row.one;
    fields.set([...row.at, bornS, ...turned(drift), grow, wideM / 1000, stuff, longM / 1000], rowsAt + ROW_WORDS * n);
    over(row, b => {
      const range = 4 * bins + 2 * b;
      if (!fields[range + 1]) fields[range] = n;
      fields[range + 1] = n + 1;
      wide[b] = Math.max(wide[b]!, len(sub(row.aside, asides[b]!)) + row.reach.aside);
    });
  });
  for (const way of [1, -1]) for (let b = way > 0 ? 1 : bins - 2; b >= 0 && b < bins; b += way) wide[b] = Math.max(wide[b]!, wide[b - way]! - (1 - shift) * binKm);
  asides.forEach((aside, b) => { fields.set([...add(add(start, along, (b + 0.5) * binKm), aside), wide[b]!], 4 * b); });
  return { start, along, binKm, bins, rowsAt, cellKm, fields };
}

export interface PuffCloud { readonly born: readonly Born[]; readonly up: Vector3; readonly cellM: number; readonly untilS: number }
export function packPuffVolume({ born, up, cellM, untilS }: PuffCloud, radiusM: number, star: Vector3): VolumeBoundRecord {
  const radiusKm = radiusM / 1000, [east, north] = eastNorth(up), puffs = sorted(born, untilS, cellM / 1000, radiusKm, v => [dot(v, east), dot(v, north), dot(v, up)], up);
  const ends = born.map(({ atM, bornS, wideM, grow, drift, longM }) => { const wide = puffRadius(Math.min(untilS - bornS, PUFF_LASTS_S), wideM, grow); return { atM, reachM: PUFF_ROUND * Math.max(wide, longM, 1.25 * cellM) + len(drift) * wide }; });
  const edge = (side: number) => [0, 1, 2].map(i => side * Math.max(...ends.map(({ atM, reachM }) => side * atM[i]! + reachM))) as Vector3, leastM = edge(-1), mostM = edge(1);
  const topKm = Math.max(...ends.map(({ atM, reachM }) => len(atM) + reachM)) / 1000 - radiusKm;
  return { ...packSkyVolumeBound({
    sky: { radiusKm, topKm, hours: 48, eyeDir: up, flowKmH: [0, 0, 0], starDir: star, quality: 1, lean: true, drawClouds: true, shafts: false,
      billowSide: COMPACT_BILLOW_SIDE, sheets: [], billows: compactBillows(), puffs },
    leastM, sizeM: sub(mostM, leastM) as Vector3, up, minStepM: 0, maxExtinctionPerM: Math.max(...born.map(({ stuff, wideM, longM }) => puffThick(wideM, stuff, longM))), lamps: [],
  }), sharedBillows: true, dense: true, live: true };
}
