import * as det from '../../../../core/math/det';
import { byName, draw, inCell } from '../../../../core/random/chain';
import { succeeded } from '../../../../core/result';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { SphereCell } from '../../../../makers/life/biospheres/fields';
import { faceOf } from '../../../../core/math/geometry/cube';
import type { Answer } from '../../../../universe/address/faces';
import { seconds, YEAR_S, type Moment } from '../../../../universe/time/clock';
import { cellLevel } from '../../../run/things/ground/strewn';
import type { CensusEntry, CrowdForm } from './form';
import { cellSideM, dirIn, type CellCrowd, type Grounds, type Placer } from './placer';

export interface Taken { readonly id: string; readonly since: Moment }

export interface One {
  readonly id: string;
  readonly formId: string;
  readonly dir: Vec3;
  readonly ageYr: number;
  readonly sizeShare: number;
  readonly fallenForYr?: number;
  readonly taken: boolean;
}

export const leafLevel = (radiusM: number, form: CrowdForm, base: number): number => Math.max(base, cellLevel(radiusM, Math.max(8, Math.min(2000, 64 * form.widthM))));

const years = (date: Moment): number => seconds(date) / YEAR_S;

function reflected(x: number): number {
  const m = ((x % 2) + 2) % 2;
  return Math.min(1 - 1e-9, m < 1 ? m : 2 - m);
}

function oneAt(grounds: Grounds, form: CrowdForm, leaf: SphereCell, k: number, date: Moment, taken: ReadonlyMap<string, Moment>): One {
  const stand = byName(grounds.seed, 'stand', form.id), own = inCell(stand, 'individual', leaf.face, leaf.level, leaf.i, leaf.j, k);
  const cluster = form.company > 1 ? Math.floor(k / form.company) : -1;
  let u = draw(own, 'life.u'), v = draw(own, 'life.v');
  if (cluster >= 0) {
    const centre = inCell(stand, 'community', leaf.face, leaf.level, leaf.i, leaf.j, cluster), wide = 1.5 * Math.sqrt(form.company) * Math.max(form.widthM, 0.1) / cellSideM(grounds.radiusM, leaf.level);
    const r = wide * Math.sqrt(-2 * det.log(1 - 0.999 * u)), turn = 2 * Math.PI * v;
    u = reflected(draw(centre, 'life.u') + r * det.cos(turn));
    v = reflected(draw(centre, 'life.v') + r * det.sin(turn));
  }
  const id = `${form.id}@${leaf.face}.${leaf.level}.${leaf.i}.${leaf.j}#${k}`;
  const span = form.lifeYr * (0.6 + 0.8 * draw(own, 'life.span')), turns = years(date) / span + draw(own, 'life.phase'), ageYr = (turns - Math.floor(turns)) * span;
  const since = taken.get(id);
  return {
    id, formId: form.id, dir: dirIn(leaf, u, v), ageYr,
    // source: von Bertalanffy 1938, growth slows towards the full size
    sizeShare: Math.max(0.1, (1 - det.exp(-3 * ageYr / span)) / (1 - det.exp(-3))),
    ...ageYr < form.fallenYr && { fallenForYr: ageYr },
    taken: since !== undefined && since <= date && years(since) >= years(date) - ageYr,
  };
}

export function insideCell({ face, level, i, j }: SphereCell, dir: Vec3): boolean {
  const at = faceOf([...dir]), n = det.pow2(level);
  return at.face === face && Math.min(n - 1, Math.floor((at.u + 1) / 2 * n)) === i && Math.min(n - 1, Math.floor((at.v + 1) / 2 * n)) === j;
}

const ancestor = ({ face, level, i, j }: SphereCell, at: number): SphereCell => ({ face, level: at, i: Math.floor(i / det.pow2((level - at))), j: Math.floor(j / det.pow2((level - at))) });

export interface Crowded { readonly entry: CensusEntry; readonly living: number }
export interface CrowdedCell { readonly cell: SphereCell; readonly areaM2: number; readonly forms: readonly Crowded[] }

export const MOST_LEAVES = 1024;

export function crowdsOf(grounds: Grounds, place: Placer, cell: SphereCell, date: Moment, taken: readonly Taken[] = []): Answer<CrowdedCell> {
  const coarse = place.crowd(cell.level > place.base ? ancestor(cell, place.base) : cell, date);
  if (!coarse.ok) return coarse;
  const gone = new Map(taken.map(t => [t.id, t.since]));
  const forms: Crowded[] = [];
  let areaM2 = coarse.value.areaM2;
  const fine = new Map<number, CellCrowd>();
  for (const { entry } of coarse.value.counts) {
    const level = Math.min(cell.level, leafLevel(grounds.radiusM, entry.form, place.base));
    let here = level <= place.base ? coarse.value : fine.get(level);
    if (!here) {
      const found = place.crowd(ancestor(cell, level), date);
      if (!found.ok) return found;
      fine.set(level, here = found.value);
    }
    const held = here.counts.find(c => c.entry.form.id === entry.form.id);
    if (!held) continue;
    let living = held.count;
    if (cell.level > level) {
      const leaf = here.cell;
      living = 0;
      for (let k = 0; k < held.count; k++) if (insideCell(cell, oneAt(grounds, entry.form, leaf, k, date, gone).dir)) living++;
    }
    for (const [id] of gone) {
      const found = takenOne(grounds, place, id, date, gone);
      if (!found.ok) return found;
      if (found.value?.formId === entry.form.id && found.value.taken && insideCell(cell, found.value.dir)) living--;
    }
    if (living > 0) forms.push({ entry: held.entry, living });
  }
  if (cell.level > place.base) {
    const own = place.crowd(cell, date);
    if (!own.ok) return own;
    areaM2 = own.value.areaM2;
  }
  return succeeded({ cell, areaM2, forms });
}

function takenOne(grounds: Grounds, place: Placer, id: string, date: Moment, taken: ReadonlyMap<string, Moment>): Answer<One | undefined> {
  const [formId, address] = id.split('@'), [where, index] = (address ?? '').split('#'), [face, level, i, j] = (where ?? '').split('.').map(Number), k = Number(index);
  if (formId === undefined || ![face, level, i, j, k].every(Number.isInteger)) return succeeded(undefined);
  const leaf = { face: face!, level: level!, i: i!, j: j! }, held = place.crowd(leaf, date);
  if (!held.ok) return held;
  const counted = held.value.counts.find(c => c.entry.form.id === formId);
  return succeeded(counted && k < counted.count ? oneAt(grounds, counted.entry.form, leaf, k, date, taken) : undefined);
}

export function onesOf(grounds: Grounds, place: Placer, cell: SphereCell, date: Moment, leastHeightM: number, most: number, taken: readonly Taken[] = []): Answer<{ readonly ones: readonly One[]; readonly left: number }> {
  const coarse = place.crowd(cell.level > place.base ? ancestor(cell, place.base) : cell, date);
  if (!coarse.ok) return coarse;
  const gone = new Map(taken.map(t => [t.id, t.since])), ones: One[] = [];
  let left = 0;
  const tallest = [...coarse.value.counts].filter(c => c.entry.form.heightM >= leastHeightM).sort((a, b) => b.entry.form.heightM - a.entry.form.heightM || (a.entry.form.id < b.entry.form.id ? -1 : 1));
  for (const { entry, count } of tallest) {
    const level = leafLevel(grounds.radiusM, entry.form, place.base);
    if (ones.length >= most || cell.level < level && det.pow(4, (level - cell.level)) > MOST_LEAVES) {
      left += count;
      continue;
    }
    const wide = det.pow2(Math.max(0, level - cell.level)), top = cell.level >= level ? ancestor(cell, level) : { face: cell.face, level, i: cell.i * wide, j: cell.j * wide };
    for (let b = 0; b < wide; b++) for (let a = 0; a < wide; a++) {
      const leaf = { ...top, i: top.i + a, j: top.j + b }, held = place.crowd(leaf, date);
      if (!held.ok) return held;
      const n = held.value.counts.find(c => c.entry.form.id === entry.form.id)?.count ?? 0;
      for (let k = 0; k < n; k++) {
        const one = oneAt(grounds, entry.form, leaf, k, date, gone);
        if (cell.level > level && !insideCell(cell, one.dir)) continue;
        if (ones.length < most) ones.push(one); else left++;
      }
    }
  }
  return succeeded({ ones, left });
}
