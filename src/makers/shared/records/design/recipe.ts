import { attempt, failed, type Result } from '../../../../core/result';
import type { Bases } from './bases';
import type { RecordFault } from '../faults';
import { RECIPE_VERSION, type DesignRecord, type Loan, type Recipe, type Tint } from '../form';
import { grown } from './grown';
import { isTint } from '../places';

const isObject = (x: unknown): x is Readonly<Record<string, unknown>> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isSetting = (x: unknown): x is number | Tint => typeof x === 'number' ? Number.isFinite(x) : isTint(x);
const allOf = <T>(x: unknown, is: (v: unknown) => v is T): x is Readonly<Record<string, T>> => isObject(x) && Object.values(x).every(is);
const isText = (x: unknown): x is string => typeof x === 'string';
const isLoan = (x: unknown): x is Loan => isObject(x) && isText(x.slot) && isText(x.from) && isText(x.fromSlot);
const isBlend = (x: unknown): x is NonNullable<Recipe['blended']> => isObject(x) && isText(x.with) && typeof x.share === 'number' && x.share >= 0 && x.share <= 1;

export const written = (record: DesignRecord): string => JSON.stringify(record.recipe);

export function read(text: string, bases: Bases): Result<DesignRecord, RecordFault> {
  const parsed = attempt((): unknown => JSON.parse(text), (thrown): RecordFault => ({ kind: 'bad-recipe', why: String(thrown) }));
  if (!parsed.ok) return parsed;
  const x = parsed.value, bad = (why: string): Result<never, RecordFault> => failed({ kind: 'bad-recipe', why });
  if (!isObject(x)) return bad('no object');
  if (x.v !== RECIPE_VERSION) return bad(`version ${String(x.v)}`);
  if (!isText(x.base)) return bad('no base');
  if (!Array.isArray(x.lent) || !x.lent.every(isLoan)) return bad('lent');
  if (!allOf(x.numbers, isSetting)) return bad('numbers');
  if (!allOf(x.choices, isText)) return bad('choices');
  if (x.blended !== undefined && !isBlend(x.blended)) return bad('blended');
  return grown({ v: RECIPE_VERSION, base: x.base, lent: x.lent, numbers: x.numbers, choices: x.choices, ...x.blended && { blended: x.blended } }, bases);
}
