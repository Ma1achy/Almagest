import { attempt, failed, succeeded, type Result } from '../../../../../core/result';
import { field } from '../../../../../ui/universe/conditions.dev';

export interface Product { readonly law: string; readonly of: Readonly<Record<string, number>>; readonly is: number; readonly within: number }
export interface Comparison { readonly law: string; readonly that: string }
export type Rule = Product | Comparison;
export interface Held { readonly law: string; readonly holds: boolean; readonly waits?: boolean; readonly found: string }
interface NoReading { readonly kind: 'no-reading'; readonly say: string }

const number = /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i;
const read = (root: object, path: string): Result<unknown, NoReading> =>
  attempt(() => field(root, path), cause => ({ kind: 'no-reading', say: `${path}: ${cause instanceof Error ? cause.message : String(cause)}` } as const));
const side = (root: object, text: string): Result<unknown, NoReading> =>
  number.test(text) ? succeeded(Number(text)) : text.startsWith("'") ? succeeded(text.slice(1, -1)) : read(root, text);
const short = (value: unknown) => (JSON.stringify(value) ?? 'nothing').slice(0, 160);

function numeric(root: object, path: string): Result<number, NoReading> {
  const found = side(root, path);
  if (!found.ok) return found;
  const value = typeof found.value === 'string' && number.test(found.value) ? Number(found.value) : found.value;
  return typeof value === 'number' && Number.isFinite(value) ? succeeded(value) : failed({ kind: 'no-reading', say: `${path} is ${short(value)} and no number` });
}

function product(root: object, { law, of, is, within }: Product): Held {
  let value = 1;
  for (const [path, power] of Object.entries(of)) {
    const found = numeric(root, path);
    if (!found.ok) return { law, holds: false, found: found.error.say };
    value *= found.value ** power;
  }
  return { law, holds: Math.abs(value / is - 1) <= within, found: `${value.toPrecision(6)} where the law gives ${is}` };
}

function compared(root: object, { law, that }: Comparison): Held {
  const [, left = '', op = '', right = '', share] = /^(.+?) (<=|>=|<|>|=|!=|~) (.+?)(?: within (\S+))?$/.exec(that) ?? [];
  if (op === '=' || op === '!=') {
    const a = side(root, left), b = side(root, right);
    if (!a.ok || !b.ok) return { law, holds: false, found: !a.ok ? a.error.say : !b.ok ? b.error.say : '' };
    const same = JSON.stringify(a.value) === JSON.stringify(b.value);
    return { law, holds: same === (op === '='), found: `${short(a.value)} and ${short(b.value)}` };
  }
  const a = numeric(root, left), b = numeric(root, right);
  if (!a.ok || !b.ok) return { law, holds: false, found: !a.ok ? a.error.say : !b.ok ? b.error.say : `${that} is no comparison` };
  const [x, y] = [a.value, b.value];
  const holds = op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : op === '>=' ? x >= y : Math.abs(x - y) <= Number(share) * Math.abs(y);
  return { law, holds, found: `${x} ${op} ${y}` };
}

export const held = (root: object, rule: Rule): Held => 'of' in rule ? product(root, rule) : compared(root, rule);
