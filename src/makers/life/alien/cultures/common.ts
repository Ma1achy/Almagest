import { broken } from '../../../../core/result';
import type { Stuff, Thing } from './make';

type Material = Omit<Stuff, 'refl' | 'tran' | 'emit'> & { refl: number[]; tran?: number[]; emit?: number[] };
type Value = number | string | Value[];
type Design = { parts: Thing['parts']; vars?: Record<string, Value> };
type Common = { stuff: Record<string, Stuff>; things: Record<string, Thing> };

function valid(value: Value): boolean {
  return !Array.isArray(value) || (value.length === 2 && value.every(valid));
}

export function common(record: { stuff: Record<string, Material>; things: Record<string, Design> }): Common {
  for (const [name, material] of Object.entries(record.stuff)) {
    for (const field of ['refl', 'tran', 'emit'] as const) {
      const colour = material[field];
      if (colour && colour.length !== 3) broken(`expected three values for ${name}.${field}`);
    }
  }
  for (const [name, thing] of Object.entries(record.things)) {
    for (const [key, value] of Object.entries(thing.vars ?? {})) {
      if (!valid(value)) broken(`expected a pair for ${name}.${key}`);
    }
  }
  return record as Common;
}
