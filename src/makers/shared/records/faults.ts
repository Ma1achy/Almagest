import { unhandled } from '../../../core/result';
import type { Tint } from './form';

export type RecordFault =
  | { readonly kind: 'unknown-design'; readonly id: string }
  | { readonly kind: 'unlike-kinds'; readonly first: string; readonly second: string }
  | { readonly kind: 'no-handle'; readonly key: string }
  | { readonly kind: 'out-of-range'; readonly key: string; readonly value: number | Tint; readonly range: readonly [number, number] }
  | { readonly kind: 'no-such-choice'; readonly key: string; readonly value: string }
  | { readonly kind: 'does-not-fit'; readonly slot: string; readonly from: string; readonly fromSlot: string }
  | { readonly kind: 'breaks-law'; readonly law: string; readonly why: string }
  | { readonly kind: 'bad-amount'; readonly what: string; readonly value: number }
  | { readonly kind: 'bad-recipe'; readonly why: string }
  | { readonly kind: 'nothing-fits'; readonly closest: string; readonly why: string }
  | { readonly kind: 'all-refused'; readonly refusals: readonly string[] };

export function sayFault(fault: RecordFault): string {
  switch (fault.kind) {
    case 'unknown-design': return `No design is called ${fault.id}`;
    case 'unlike-kinds': return `${fault.first} and ${fault.second} are not of one family`;
    case 'no-handle': return `Nothing is called ${fault.key} there`;
    case 'out-of-range': return `${fault.key} would be ${fault.value}, outside ${fault.range.join(' to ')}`;
    case 'no-such-choice': return `${fault.key} cannot be ${fault.value}`;
    case 'does-not-fit': return `${fault.fromSlot} of ${fault.from} does not fit ${fault.slot}`;
    case 'breaks-law': return `${fault.law}: ${fault.why}`;
    case 'bad-amount': return `${fault.what} cannot be ${fault.value}`;
    case 'bad-recipe': return `This is no recipe: ${fault.why}`;
    case 'nothing-fits': return `No design fits this place; ${fault.closest} comes closest: ${fault.why}`;
    case 'all-refused': return `Every variant was refused: ${fault.refusals.join('; ')}`;
    default: return unhandled(fault);
  }
}
