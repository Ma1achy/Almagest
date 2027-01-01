import { wetScatterRatio } from '../../simulate/matter/light/grain';
import { sourcesOf, structures } from '../../simulate/matter/sections';
import { NONE } from '../../../core/physics/matter/types';
import { LAYER_WORDS, layerWords, recipeKey } from './layers';
import type { SurfaceRecipe } from '../../simulate/matter/patterns';
import { absorbingShare } from '../../../core/physics/light/front.twin';
import { broken } from '../../../core/result';
import { interpolateAt, mean3, type Bands } from '../../../core/physics/light/emission/bands';
import { planckTable } from '../light/planck-table';
import { mirrorFront } from '../../simulate/matter/light/front';
import { MATERIAL_WORDS, packMaterial } from './row';
import { SUBSTANCES } from '../../../core/physics/matter/substances/index';
import { sheetLossPerM } from '../../../core/physics/matter/substances/leaves';
import type { MaterialRow, Substance } from '../../../core/physics/matter/types';

export const SUBSTANCE_FLOATS = 16;
export const PLANCK = { steps: 256, from: 2, to: 3e8 } as const;
export const DARK = -80;

export const mirrored = absorbingShare;

export function substanceFloats(s: Substance, bands: Bands): number[] {
  const metal = s.metal, sent = metal ? [0, 0, 0] : mean3(bands, x => interpolateAt(s.um, s.sent, x));
  const mirror = metal ? mean3(bands, x => mirrored(interpolateAt(s.um, metal.n, x), interpolateAt(s.um, metal.k, x))) : [0, 0, 0];
  const lossAt = (um: number) => interpolateAt(s.um, s.lossPerM!, um), { scatterPerM, sheetM } = s;
  const loss = !s.lossPerM ? [0, 0, 0] : sheetM && scatterPerM ? [0, 1, 2].map(c => bands.channels[c]!.length < 2 ? mean3(bands, lossAt)[c]! : sheetLossPerM(of => mean3(bands, of)[c]!, lossAt, scatterPerM, sheetM)) : mean3(bands, lossAt);
  const ratio = !metal && s.scatterPerM && s.index > 1 ? wetScatterRatio(s.index) : 1;
  return [...sent, mirrorFront(s.index), ...mirror, Number(!!metal), ...loss, s.scatterPerM ?? 0, ...(metal ? mirror : sent).map(x => 1 - x), ratio];
}

const held = new WeakMap<Bands, WeakMap<Substance, readonly number[]>>();
// source: OURS, a sheet (a leaf, a petal) that no material asks for keeps the mean of its losses; the loss that misses its two lights least is sought when one asks
function heldFloats(s: Substance, bands: Bands, asked: boolean): readonly number[] {
  if (!asked && s.sheetM) return substanceFloats({ ...s, sheetM: undefined }, bands);
  const known = held.get(bands) ?? new WeakMap<Substance, readonly number[]>(), floats = known.get(s) ?? substanceFloats(s, bands);
  held.set(bands, known);
  known.set(s, floats);
  return floats;
}

export function planckFloats(bands: Bands): Float32Array {
  return planckTable(bands, PLANCK.steps, PLANCK.from, PLANCK.to / PLANCK.from, DARK);
}

export class MatterTable {
  private readonly rows: SurfaceRecipe[] = [];
  private readonly byWords = new Map<string, number>();
  version = 0;
  constructor(private readonly substances: readonly Substance[] = SUBSTANCES) {}

  add(r: SurfaceRecipe): number {
    for (const s of [...r.sub, r.film]) if (s !== 0xffffffff && s >= this.substances.length) broken(`No substance row ${s}`, RangeError);
    const key = recipeKey(r);
    let row = this.byWords.get(key);
    if (row === undefined) { row = this.rows.push(r) - 1; this.byWords.set(key, row); this.version++; }
    return row;
  }
  get materials(): readonly MaterialRow[] { return this.rows; }

  words(bands: Bands, detail: 'intrinsic' | 'surface' = 'intrinsic', compact = false): Uint32Array<ArrayBuffer> {
    const sub = 1;
    const patterns = detail === 'surface' && this.rows.some(r => r.layers);
    const rows = [...this.rows];
    const parents = new Map<SurfaceRecipe, number>();
    const links = patterns ? this.rows.map(row => sourcesOf(row).map(source => {
      if (!source) return NONE;
      const found = parents.get(source);
      if (found !== undefined) return found;
      const index = rows.push(source) - 1;
      parents.set(source, index);
      return index;
    })) : [];
    const ids = new Map<number, number>();
    const local = (id: number) => {
      if (!compact || id === NONE) return id;
      if (!ids.has(id)) ids.set(id, ids.size);
      return ids.get(id)!;
    };
    if (compact) for (const row of rows) {
      row.sub.forEach(local);
      local(row.film);
      local(structures[row.design ?? '']?.rind ?? NONE);
    }
    const substances = compact ? [...ids.keys()].map(id => this.substances[id] ?? broken('Supply the substance for row ' + id)) : this.substances;
    const n = substances.length;
    const planck = sub + 4 * (n + parents.size), first = planck + PLANCK.steps;
    const mat = first + (patterns ? rows.length * LAYER_WORDS / 4 : 0);
    const out = new Uint32Array(4 * (mat + 4 * Math.max(rows.length, 1))), f = new Float32Array(out.buffer);
    out.set([sub, mat, planck, PLANCK.steps]);
    const asked = new Set(rows.flatMap(row => [...row.sub, row.film, structures[row.design ?? '']?.rind ?? NONE]));
    substances.forEach((s, i) => f.set(heldFloats(s, bands, compact || asked.has(i)), 4 * sub + SUBSTANCE_FLOATS * i));
    // source: area integral of the opaque mineral spectra in each unresolved parent rock
    for (const [rock, index] of parents) {
      const mean = new Float64Array(SUBSTANCE_FLOATS);
      rock.sub.forEach((id, slot) => {
        if (id === NONE) return;
        if (local(id) >= n) broken('Include all minerals of a fragment in the substance table');
        const offset = 4 * sub + local(id) * SUBSTANCE_FLOATS;
        for (let i = 0; i < mean.length; i++) mean[i]! += rock.share[slot]! * f[offset + i]!;
      });
      f.set(mean, 4 * sub + (n + index - this.rows.length) * SUBSTANCE_FLOATS);
    }
    f.set(planckFloats(bands), 4 * planck);
    if (patterns) rows.forEach((r, i) => {
      const words = layerWords(r, local);
      words.fill(NONE, LAYER_WORDS - 4);
      if (links[i]) words.set(links[i], LAYER_WORDS - 4);
      out.set(words, 4 * first + i * LAYER_WORDS);
    });
    rows.forEach((r, i) => {
      const parent = links[i];
      const component = (slot: number) => {
        const rock = parent?.[slot];
        return rock === undefined || rock === NONE ? local(r.sub[slot]!) : n + rock - this.rows.length;
      };
      packMaterial({ ...r, film: local(r.film), sub: [component(0), component(1), component(2), component(3)] }, out, 4 * mat + MATERIAL_WORDS * i);
    });
    return out;
  }
}
