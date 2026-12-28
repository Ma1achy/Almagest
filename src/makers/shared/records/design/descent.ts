import type { Bases } from './bases';
import type { DesignRecord, Tint } from '../form';
import { originOf } from './grown';
import { settingOf } from '../places';

export interface Moved { readonly key: string; readonly from: number | Tint; readonly to: number | Tint; readonly unit: string }
export interface Descent { readonly id: string; readonly name: string; readonly bases: readonly { id: string; share: number }[]; readonly lent: DesignRecord['recipe']['lent']; readonly moved: readonly Moved[]; readonly chosen: DesignRecord['recipe']['choices']; readonly mended: readonly string[]; readonly credit?: string }

export function descentOf(record: DesignRecord, bases: Bases): Descent {
  const { recipe } = record, origin = originOf(record, bases), share = recipe.blended?.share ?? 0;
  const moved = Object.entries(recipe.numbers).flatMap(([key, asked]): Moved[] => {
    const handle = record.numbers[key], had = origin.numbers[key];
    return handle ? [{ key, from: had ? settingOf(origin.body, had) : settingOf(record.body, handle), to: handle.scale === 'light' ? asked : settingOf(record.body, handle), unit: handle.scale === 'light' ? 'times' : handle.unit }] : [];
  });
  return { id: record.id, name: record.name, bases: [{ id: origin.id, share: 1 - share }, ...recipe.blended ? [{ id: recipe.blended.with, share }] : []], lent: recipe.lent, moved, chosen: recipe.choices, mended: record.mended, ...origin.credit && { credit: origin.credit } };
}
