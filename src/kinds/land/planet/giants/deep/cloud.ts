// source: cloud/giant-descent src/volume.rs (build): the cloud, what falls from it and the shreds between decks at one height over one place.
import { clamp } from '../../../../../core/math/vec';
import { lump, ramp, type Grain } from './grain';
import { column, type Column, type Layer, type Reach } from './shape';

export interface Place {
  readonly decks: readonly Layer[];
  readonly amounts: readonly number[];
  readonly grain: Grain;
  readonly leanEast: number;
  readonly leanNorth: number;
  readonly storm: number;
  readonly stormDeck: number;
  readonly reach: Reach;
}

export const columnsOf = (place: Place): Column[] => place.decks.map((d, k) => column(d, k, place.amounts[k]!, place.grain, place.reach));

function boiling(place: Place, d: number): number {
  const u = place.reach.unit, salt = 300 + 11 * d, g = place.grain;
  const f = g.plane(88 * u, 61 * u, salt, 0, 0) + 0.7 * g.plane(31 * u, 25 * u, salt + 1, 0, 0) + 0.35 * g.plane(12 * u, 12 * u, salt + 2, 0, 0);
  return 0.16 + 1.1 * ramp(-0.9, 1.5, f + 0.9 * (place.decks[d]!.vigour - 0.2));
}

export function deckShares(place: Place, columns: readonly Column[], z: number, halfKm: number): number[] {
  const { unit: u, cellKm: cell } = place.reach;
  return place.decks.map((dk, d) => {
    const cl = columns[d]!, h = dk.thickKm;
    if (cl.cover < 0.004 || z < cl.base - 0.3 * h - halfKm || z > cl.top + 0.35 * h + 2 * cl.blur + halfKm) return 0;
    const boil = boiling(place, d);
    let lost = 0;
    const fine = (l: number, amp: number, n: number) => {
      const kept = ramp(1.6, 3.2, l * u / Math.max(cell, 2 * halfKm));
      if (kept < 1) lost += (1 - kept) * amp * amp;
      if (!(kept > 0)) return 0;
      const drawn = 1 + 1.5 * Math.max(1 - boil, 0);
      const x = place.grain.solid(l * u * drawn, l * u, 0.72 * l * u, z, n + d * 7, place.leanEast);
      return kept * amp * boil * (lump(x) * Math.max(dk.vigour, 0.35) + x * (1 - Math.max(dk.vigour, 0.35)) * 0.6);
    };
    const e = h * (fine(9.5, 0.30, 50) + fine(5.2, 0.22, 51) + fine(2.6, 0.13, 52) + fine(1.35, 0.08, 53));
    const w = cl.blur + h * Math.sqrt(lost) + 0.6 * halfKm;
    const up = ramp(-0.35 * w, 1.1 * w, cl.top + e - z), low = ramp(-0.5 * w - 0.4 * halfKm, 0.9 * w + 0.4 * halfKm, z - cl.base - 0.5 * e);
    const t = clamp((z - cl.base) / Math.max(cl.top - cl.base, 0.5), 0, 1);
    const spread = 1.5 * Math.sqrt(lost), clump = ramp(-0.10 - spread, 0.24 + spread, e / h + 0.11 * Math.max(1 - boil, 0));
    return dk.perKm / dk.mostPerKm * 2.9 * cl.cover * up * low * (0.35 + 1.0 * t) * (0.06 + 0.94 * clump)
      * (1 + (1.45 + 2.25 * dk.vigour) * Math.min(lost / 0.16, 1) ** 0.7);
  });
}

export function falling(place: Place, z: number, halfAcrossKm = Infinity): number {
  const { unit: u, cellKm: cell } = place.reach;
  let out = 0;
  place.decks.forEach((dk, d) => {
    const h = dk.thickKm, dz = dk.baseKm + 0.1 * h - z, len = 1.25 * h;
    if (!(dz > -0.2 * h && dz < 2.4 * len && Math.abs(place.leanEast * dz) < halfAcrossKm)) return;
    const way = dz * (0.6 + 1.1 * dz / len), from = place.grain.moved(place.leanEast * way, place.leanNorth * way);
    const rain = column(dk, d, place.amounts[d]!, from, place.reach).rain;
    if (!(rain > 0.01)) return;
    const l = 3.6 * u;
    const streak = l > 2 * cell ? ramp(-0.5, 1.3, from.solid(l, l, 14 * u, z, 61, 0) + 0.6 * from.solid(2.8 * l, 2.8 * l, z / 3.3, z, 62, 0)) : 0.42;
    out += rain * streak * Math.exp(-Math.max(dz, 0) / (0.6 * len)) * ramp(-0.2 * h, 0.1 * h, dz) * (0.35 + 0.65 * dk.vigour) * 0.8;
  });
  return out;
}

export function shreds(place: Place, z: number): number[] {
  const u = place.reach.unit, out = place.decks.map(() => 0);
  for (let d = 1; d < place.decks.length; d++) {
    const under = place.decks[d]!, over = place.decks[d - 1]!;
    const a = under.baseKm + under.thickKm * 1.1, b = over.baseKm - 0.12 * over.thickKm;
    if (!(z > a && z < b)) continue;
    const l = 21 * u, lz = 0.30 * l;
    const f = place.grain.solid(l, l, lz, z, 70, 0) + 0.5 * place.grain.solid(l / 2.3, l / 2.3, lz / 2.1, z, 71, 0) + 0.27 * place.grain.solid(l / 5.1, l / 5.1, lz / 4.4, z, 72, 0);
    const t = (z - a) / (b - a);
    out[d] = 0.02 * ramp(1.0, 2.1, f + 0.5 * place.amounts[d - 1]!) * 4 * t * (1 - t);
  }
  return out;
}

export function smallStorms(place: Place, z: number, halfKm: number): number {
  const { unit: u, cellKm: cell } = place.reach;
  if (!(cell > 14 * u && place.storm > 0.02)) return 0;
  const first = place.decks[0]!, deep = place.decks[place.stormDeck]!, top = first.baseKm + 1.3 * first.thickKm;
  return 0.10 * place.storm * ramp(deep.baseKm - halfKm, deep.baseKm + halfKm, z) * ramp(top + halfKm, top - halfKm, z);
}
