import { failed, type Result } from '../../../core/result';
import { workshop } from './workshop';
import { build, type FitFault } from './build';
import type { VehicleAge } from './life';
import type { Assembly, Bearing, BuildAt, Fitting, Role } from './parts';

export interface Plan {
  readonly name: string;
  readonly parts: readonly (Role | Bearing)[];
}

export function makePlan<Shape>(
  plan: Plan, stock: ReadonlyMap<string, Fitting<Shape>>, at: BuildAt,
): Result<Assembly<Shape> & { readonly service: ReadonlyMap<string, VehicleAge> }, FitFault> {
  const parts: Fitting<Shape>[] = [];
  for (const key of plan.parts) {
    const part = stock.get(key);
    if (!part) return failed({ kind: 'missing-fitting', part: plan.name, target: key });
    if (part.role !== key && part.support !== key && part.foundation?.kind !== key)
      return failed({ kind: 'invalid-fitting', part: part.id, why: 'Supply a fitting for ' + key + '.' });
    parts.push(part);
  }
  const made = build(parts, at);
  if (!made.ok) return made;
  for (const part of parts) {
    if (!made.value.parts.some(fitting => fitting.id === part.id))
      return failed({ kind: 'missing-fitting', part: plan.name, target: part.id });
  }
  return made;
}

export interface StockOffer<Shape> {
  readonly id: string;
  readonly since: BuildAt['built'];
  readonly stock: ReadonlyMap<string, Fitting<Shape>>;
}

export function choosePlan<Shape>(plan: Plan, offers: readonly StockOffer<Shape>[], at: BuildAt) {
  return workshop(offers, at.built, offer => makePlan(plan, offer.stock, at));
}

// source: requested basic assemblies. Sizes, materials, loads and fittings come from the workshop.
export const plans = [
  { name: 'Cart', parts: ['frame', 'wheel', 'deck', 'drive', 'joint', 'control', 'radiator'] },
  { name: 'Mill', parts: ['ground', 'frame', 'floor', 'drive', 'joint', 'tool', 'radiator'] },
  { name: 'Tower', parts: ['ground', 'frame', 'shell', 'floor', 'opening', 'place'] },
  { name: 'Liner', parts: ['hull', 'frame', 'deck', 'drive', 'store', 'joint', 'control', 'radiator', 'lamp', 'place'] },
  { name: 'Station', parts: ['orbit', 'frame', 'shell', 'lock', 'store', 'collector', 'radiator', 'place'] },
  { name: 'Cloud city', parts: ['envelope', 'frame', 'floor', 'shell', 'opening', 'control', 'place'] },
] as const satisfies readonly Plan[];
