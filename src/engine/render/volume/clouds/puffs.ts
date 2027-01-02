import { add, dot, len, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import { seconds, steps, type Moment } from '../../../../universe/time/clock';
import { alongAxes } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import { eastNorth } from '../../../../core/physics/frames/stand';
import type { VolumeBoundRecord } from '../march';
import { PUFF_ROUND, PUFF_SEEN, CLOCK_TURN_S, puffRadius, puffShown, puffThick } from './puffs.twin';
import { compactBillows, COMPACT_BILLOW_SIDE } from './dense';
import { packSkyVolumeBound, type CloudPuffInput } from './pack';

// source: rust/src/craft/staging/track.rs LASTS_S and puffs.wgsl puff_shown, seconds after which no smoke of a trail is left
export const TRAIL_LASTS_S = 1.2 * 768;
// source: in the bands of skyBandsUm. Alumina: MEASURED in NASA KSC01pp0824, STS-100: the sunny side of the column is 0.85, 0.64 and 0.50 of its white banks in red, green and blue, and thick smoke sends back exp(-2.6 s) by closure.wgsl cloudSimilarityLoss4; the film bends these a little. That is a seventh of what the 0.2 % of iron oxide in the propellant would take if all of it stayed in the smoke (en.wikipedia.org, Space Shuttle Solid Rocket Booster). Soot: ESTIMATE, half
const ALBEDO = { alumina: [0.982, 0.986, 0.994, 0.998], soot: [0.5, 0.5, 0.5, 0.5] } as const;
export interface Born { readonly bornS: number; readonly atM: Vector3; readonly drift: Vector3; readonly grow: number; readonly wideM: number; readonly covers: number; readonly longM: number; readonly until: number; readonly burnt: number; readonly windMS: Vector3 }
export const cloudClock = (moment: Moment): number => seconds(moment % steps(CLOCK_TURN_S));

// source: puffs.wgsl puff_read, the depth through the middle of a puff
const puffDepth = ({ wideM, grow, covers, longM }: Pick<Born, 'wideM' | 'grow' | 'covers' | 'longM'>, ageS: number) => { const own = puffRadius(ageS, wideM, grow); return 2 * PUFF_ROUND * own * puffThick(own, covers, longM); };
export const puffGone = (one: Born, nowS: number) => puffDepth(one, nowS - one.bornS) <= PUFF_SEEN;
export interface Puff { readonly atM: Vector3; readonly radiusM: number; readonly lossPerM: number }
export function puffAt({ bornS, atM, drift, grow, wideM, covers, longM, until, windMS }: Born, nowS: number): Puff | undefined {
  const ageS = nowS - bornS, shown = puffShown(ageS, until, puffDepth({ wideM, grow, covers, longM }, ageS)), radiusM = puffRadius(ageS, wideM, grow);
  return shown > 0 ? { atM: add(add(atM, drift, radiusM), windMS, Math.max(ageS, 0)) as Vector3, radiusM, lossPerM: puffThick(radiusM, covers, longM) * shown } : undefined;
}

// source: OURS, seconds over which the wind may carry a puff on from where it is sorted, until the trail is made again
const MADE_AGAIN_S = 6;
const BINS_MOST = 512, ROW_WORDS = 16;
const ends = ({ bornS, until }: Born, nowS: number) => Math.max(Math.min(nowS - bornS, 1.2 * Math.abs(until)), 0);
const rides = (one: Born, nowS: number) => add(one.atM, one.windMS, ends(one, nowS)) as Vector3;
function sorted(born: readonly Born[], untilS: number, cellKm: number, radiusKm: number, turned: (v: Vector3) => Vector3, up: Vector3): CloudPuffInput {
  const local = (atM: Vector3) => turned(sub(scale(atM, 1e-3), scale(up, radiusKm)) as Vector3), at = born.map(one => local(rides(one, untilS))), firsts = born.map(({ atM }) => local(atM)), from = at[0]!, chord = sub(at.at(-1)!, from);
  const along: Vector3 = len(chord) > 0 ? unit(chord) : [0, 0, 1];
  const reach = born.map(one => {
    const { wideM, grow, drift, longM, windMS } = one, widest = puffRadius(ends(one, untilS), wideM, grow) / 1000, wide = Math.max(widest, 1.25 * cellKm), off = len(drift) * widest + len(windMS) * MADE_AGAIN_S / 1000;
    return { aside: PUFF_ROUND * wide + off, along: PUFF_ROUND * Math.max(wide, longM / 1000) + off };
  });
  const places = at.map(p => dot(sub(p, from), along)), least = Math.min(...places.map((s, i) => s - reach[i]!.along)), most = Math.max(...places.map((s, i) => s + reach[i]!.along));
  const bins = Math.min(BINS_MOST, Math.max(1, Math.ceil((most - least) / (4 * cellKm)))), binKm = (most - least) / bins, start = add(from, along, least);
  const rows = born.map((one, i) => { const s = places[i]! - least, aside = sub(sub(at[i]!, start), scale(along, s)) as Vector3; return { one, at: at[i]!, first: firsts[i]!, s, aside, reach: reach[i]! }; }).sort((a, b) => a.one.bornS - b.one.bornS);
  const middles = Array.from({ length: bins }, () => ({ sum: [0, 0, 0] as Vector3, many: 0 }));
  const over = ({ s, reach: { along: far } }: typeof rows[number], each: (b: number) => void) => { for (let b = Math.max(0, Math.floor((s - far) / binKm)); b <= Math.min(bins - 1, Math.floor((s + far) / binKm)); b++) each(b); };
  for (const row of rows) over(row, b => { const held = middles[b]!; held.sum = add(held.sum, row.aside) as Vector3; held.many++; });
  const held = middles.flatMap(({ sum, many }, b) => many ? [{ b, aside: scale(sum, 1 / many) as Vector3 }] : []);
  const asides = middles.map((_, b) => { const after = Math.max(held.findIndex(one => one.b >= b), 0), to = held[after]!, before = held[Math.max(after - 1, 0)]!, share = to.b > before.b ? Math.min(Math.max((b - before.b) / (to.b - before.b), 0), 1) : 0; return b > to.b ? to.aside : add(scale(before.aside, 1 - share), to.aside, share) as Vector3; });
  const shift = Math.min(0.8, asides.reduce((top, aside, b) => b ? Math.max(top, len(sub(aside, asides[b - 1]!)) / binKm) : 0, 0));
  const fields = new Float32Array(Math.ceil(bins * 6 / 4) * 4 + ROW_WORDS * born.length), rowsAt = fields.length - ROW_WORDS * born.length, wide = new Float64Array(bins);
  rows.forEach((row, n) => {
    const { bornS, drift, grow, wideM, covers, longM, until, burnt, windMS } = row.one;
    fields.set([...row.first, bornS, ...turned(drift), grow, wideM / 1000, covers, longM / 1000, until, ...turned(scale(windMS, 1e-3) as Vector3), Math.abs(burnt)], rowsAt + ROW_WORDS * n);
    over(row, b => {
      const range = 4 * bins + 2 * b;
      if (!fields[range + 1]) fields[range] = n;
      fields[range + 1] = n + 1;
      wide[b] = Math.max(wide[b]!, len(sub(row.aside, asides[b]!)) + row.reach.aside);
    });
  });
  for (const way of [1, -1]) for (let b = way > 0 ? 1 : bins - 2; b >= 0 && b < bins; b += way) wide[b] = Math.max(wide[b]!, wide[b - way]! - (1 - shift) * binKm);
  asides.forEach((aside, b) => { fields.set([...add(add(start, along, (b + 0.5) * binKm), aside), wide[b]!], 4 * b); });
  return { start, along, binKm, bins, rowsAt, cellKm, fields, albedo: ALBEDO[born.some(({ burnt }) => burnt > 0) ? 'alumina' : 'soot'] };
}

export interface PuffCloud { readonly born: readonly Born[]; readonly up: Vector3; readonly cellM: number; readonly untilS: number; readonly toBall?: Vector3 }
// source: air/part.wgsl airToBall, the smoke is marched with the air where the figure of the world is a ball, and so are its places, ways and winds; that a puff is drawn out there by as much as the world is flat is left
export function packPuffVolume({ born: given, up: stands, cellM, untilS, toBall }: PuffCloud, radiusM: number, beam: Vector3): VolumeBoundRecord {
  const turned = (v: Vector3) => alongAxes(v, toBall), up = unit(turned(stands)), star = turned(beam), born = given.map(one => ({ ...one, atM: turned(one.atM), drift: turned(one.drift), windMS: turned(one.windMS) }));
  const radiusKm = radiusM / 1000, [east, north] = eastNorth(up), puffs = sorted(born, untilS, cellM / 1000, radiusKm, v => [dot(v, east), dot(v, north), dot(v, up)], up);
  const held = born.map(one => { const { wideM, grow, drift, longM, windMS } = one, wide = puffRadius(ends(one, untilS), wideM, grow); return { atM: rides(one, untilS), reachM: PUFF_ROUND * Math.max(wide, longM, 1.25 * cellM) + len(drift) * wide + len(windMS) * MADE_AGAIN_S }; });
  const edge = (side: number) => [0, 1, 2].map(i => side * Math.max(...held.map(({ atM, reachM }) => side * atM[i]! + reachM))) as Vector3, leastM = edge(-1), mostM = edge(1);
  const topKm = Math.max(...held.map(({ atM, reachM }) => len(atM) + reachM)) / 1000 - radiusKm;
  return { ...packSkyVolumeBound({
    sky: { radiusKm, topKm, hours: 48, eyeDir: up, flowKmH: [0, 0, 0], starDir: star, quality: 1, lean: true, drawClouds: true, shafts: false,
      billowSide: COMPACT_BILLOW_SIDE, sheets: [], billows: compactBillows(), puffs },
    leastM, sizeM: sub(mostM, leastM) as Vector3, up, minStepM: 0, maxExtinctionPerM: Math.max(...born.map(({ covers, wideM, longM }) => puffThick(wideM, covers, longM))), lamps: [],
  }), sharedBillows: true, dense: true, live: true };
}
