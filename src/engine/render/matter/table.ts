import { broken } from '../../../core/result';
import { interpolateAt, mean3, type Bands } from '../../../core/physics/light/bands';
import { radiance } from '../../../core/physics/light/planck';
import { mirrorFront } from '../../simulate/matter/light/front';
import { MATERIAL_WORDS, packMaterial } from './row';
import { SUBSTANCES } from '../../../makers/shared/stuffs/substances';
import type { MaterialRow, Substance } from '../../../core/physics/matter/types';

export const SUBSTANCE_FLOATS = 16;
export const PLANCK = { steps: 256, from: 2, to: 3e8 } as const;
export const DARK = -80;

export const mirrored = (n: number, k: number) => ((n - 1) ** 2 + k * k) / ((n + 1) ** 2 + k * k);

export function substanceFloats(s: Substance, bands: Bands): number[] {
  const metal = s.metal, sent = metal ? [0, 0, 0] : mean3(bands, x => interpolateAt(s.um, s.sent, x));
  const mirror = metal ? mean3(bands, x => mirrored(interpolateAt(s.um, metal.n, x), interpolateAt(s.um, metal.k, x))) : [0, 0, 0];
  const loss = s.lossPerM ? mean3(bands, x => interpolateAt(s.um, s.lossPerM!, x)) : [0, 0, 0];
  return [...sent, mirrorFront(s.index), ...mirror, Number(!!metal), ...loss, s.scatterPerM ?? 0, ...(metal ? mirror : sent).map(x => 1 - x), s.inertia];
}

export function planckFloats(bands: Bands): Float32Array {
  const { steps, from, to } = PLANCK, out = new Float32Array(steps * 4);
  for (let i = 0; i < steps; i++) {
    const T = from * (to / from) ** (i / (steps - 1));
    for (let c = 0; c < 3; c++) out[4 * i + c] = Math.max(DARK, Math.log(bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(T, um, bands.z), 0)));
  }
  return out;
}

export class MatterTable {
  private readonly rows: MaterialRow[] = [];
  private readonly byWords = new Map<string, number>();
  version = 0;
  constructor(private readonly substances: readonly Substance[] = SUBSTANCES) {}

  add(r: MaterialRow): number {
    for (const s of [...r.sub, r.film]) if (s !== 0xffffffff && s >= this.substances.length) broken(`No substance row ${s}`, RangeError);
    const key = packMaterial(r).join();
    let row = this.byWords.get(key);
    if (row === undefined) { row = this.rows.push(r) - 1; this.byWords.set(key, row); this.version++; }
    return row;
  }
  get materials(): readonly MaterialRow[] { return this.rows; }

  words(bands: Bands): Uint32Array<ArrayBuffer> {
    const n = this.substances.length, sub = 1, planck = sub + 4 * n, mat = planck + PLANCK.steps;
    const out = new Uint32Array(4 * (mat + 4 * Math.max(this.rows.length, 1))), f = new Float32Array(out.buffer);
    out.set([sub, mat, planck, PLANCK.steps]);
    this.substances.forEach((s, i) => f.set(substanceFloats(s, bands), 4 * sub + SUBSTANCE_FLOATS * i));
    f.set(planckFloats(bands), 4 * planck);
    this.rows.forEach((r, i) => packMaterial(r, out, 4 * mat + MATERIAL_WORDS * i));
    return out;
  }
}
