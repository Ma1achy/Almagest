import { broken, failed, succeeded, type Result } from '../../../core/result';
// source: cloud/aliens-2, cloud/aliens-vesper
import type { Plan } from './anatomy';
import { type Coat, type Rest, rest } from './cover';
import type { Vector3 } from './kit';
import type { Stance } from './stance';
import { COATS } from './records/coats';
import { IDEAS } from './records/ideas';
import { STUDIES } from '../counts';
import { POSES } from './records/poses';
import { COATS as PEOPLE_COATS, POSES as PEOPLE_POSES } from './records/peoples/dress';
import { MAKERS } from './records/peoples/makers';
import { SIX } from './records/six';
import { COATS as VESPER_COATS, GLOW } from './records/vesper/coats';
import { POSES as VESPER_POSES } from './records/vesper/poses';
import { TEN } from './records/vesper/ten';

export interface Design { plan: Plan; coat?: Coat; poses: Readonly<Record<string, Stance>>; world: 'lyre' | 'sel' | 'vesper' | 'simmer' | 'basin' | 'stillsea'; /** Its living light, for each steradian, in units of the sunlight, of which there are 20. */ glow?: Vector3;   soil?: Vector3 }
const outline = (n: string): number => { const [lo, hi] = STUDIES[n] ?? [[0, 0, 0], [3.4, 0, 0]]; return Math.max(...hi.map((v, k) => v - lo[k]!)) / 170; };
const FIRST = Object.fromEntries(IDEAS.map(i => [`first ${i.name}`, { plan: { ...i.plan, cell: outline(`first ${i.name}`) }, poses: { stand: {} }, world: i.world } satisfies Design]));
// source: cloud/other-peoples
const HOME: Record<string, Design['world']> = { latch: 'sel', toll: 'basin', umbrel: 'vesper', pend: 'lyre', thrum: 'simmer', weft: 'stillsea' };
const WORLD: Record<string, Design['world']> = { weir: 'lyre', moorling: 'lyre', threestep: 'sel', glazier: 'sel', lampfisher: 'vesper', twain: 'vesper' };
export const DESIGNS: Readonly<Record<string, Design>> = {
  ...FIRST,
  ...Object.fromEntries(Object.entries(SIX).map(([n, plan]) => [n, { plan, coat: COATS[n]!, poses: POSES[n]!, world: WORLD[n]!, ...n === 'twain' && { glow: [0.010, 0.046, 0.042] as Vector3 } } satisfies Design])),
  ...Object.fromEntries(Object.entries(TEN).map(([n, plan]) => [n, { plan, coat: VESPER_COATS[n]!, poses: VESPER_POSES[n]!, world: 'vesper', soil: [0.115, 0.082, 0.062], ...n === 'lanternbell' && { glow: GLOW } } satisfies Design])),
  ...Object.fromEntries(Object.entries(HOME).map(([n, world]) => [n, { plan: MAKERS[n]!, coat: PEOPLE_COATS[n]!, poses: PEOPLE_POSES[n]!, world, soil: [0.24, 0.17, 0.11] } satisfies Design])),
};
export function design(id: string): Result<Design, { kind: 'design'; id: string }> {
  const d = Object.hasOwn(DESIGNS, id) && DESIGNS[id];
  return d ? succeeded(d) : failed({ kind: 'design', id });
}
export function recordedDesign(id: string): Design {
  const d = design(id);
  return d.ok ? d.value : broken(`No design '${id}'`);
}
const kept = new Map<string, Rest>();
export function body(id: string, cell?: number, plan?: Plan): Rest {
  const key = `${id}/${cell ?? ''}`, made = kept.get(key) ?? rest(plan ?? recordedDesign(id).plan, cell);
  kept.delete(key); kept.set(key, made); if (kept.size > 3) kept.delete(kept.keys().next().value!);
  return made;
}
