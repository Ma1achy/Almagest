import type { Handles, NumberHandle } from '../form';

export interface Bounds { readonly least: number; readonly most: number; readonly unit: string }
type Parts = Readonly<Record<string, readonly string[]>>;
// source: ours, as LOOK in near.ts: how far a design may move and keep its look
const LOOK = { factor: 1.6, share: 0.15 }, HANGS = 0.6;

export function measuredHandles(numbers: Readonly<Record<string, number>>, bounds: Readonly<Record<string, Bounds>>, parts: Parts, at: readonly string[] = []): Handles {
  const groupOf = new Map(Object.entries(parts).flatMap(([part, keys]) => keys.map(key => [key, part] as const))), handles: Record<string, NumberHandle> = {};
  for (const [key, { least, most, unit }] of Object.entries(bounds)) {
    const value = numbers[key], group = groupOf.get(key);
    if (value === undefined || unit === 'count' || least === most) continue;
    if (value === 0) { if (least <= 0) handles[key] = { scale: 'even', at: [[...at, key]], unit, range: [0, 0], ...group && { group, hangs: HANGS } }; continue; }
    const near = least > 0 ? [value / LOOK.factor, value * LOOK.factor] as const : [value - LOOK.share * (most - least), value + LOOK.share * (most - least)] as const;
    handles[key] = { scale: least > 0 ? 'factor' : 'even', at: [[...at, key]], unit, range: [Math.min(value, Math.max(least, near[0])), Math.max(value, Math.min(most, near[1]))], ...group && { group, hangs: HANGS } };
  }
  return { numbers: handles, choices: {}, parts: Object.fromEntries(Object.keys(parts).map(part => [part, { fits: part }])) };
}
export const lentNumbers = <T extends Readonly<Record<string, number>>>(own: T, donor: T, keys: readonly string[] = []): T =>
  ({ ...own, ...Object.fromEntries(keys.flatMap(key => key in own && key in donor ? [[key, donor[key]]] : [])) });
