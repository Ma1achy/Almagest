import { failed, succeeded, type Result } from '../../../core/result';
import type { Bases } from './design/bases';
import { blend } from './design/blend';
import { descentOf } from './design/descent';
import { draw } from './draw';
import { sayFault, type RecordFault } from './faults';
import { fits } from './design/fits';
import { CAUSES, type Cause, type DesignRecord, type Imagined, type Place, type RecordKind, type Where } from './form';
import { lend } from './design/lend';
import { read, written } from './design/recipe';
import { sheetOf } from './sheet';
import { vary } from './design/vary';

interface Ask { readonly args: readonly string[]; readonly flags: Readonly<Record<string, unknown>> }
type Answer = Result<object, RecordFault>;
const KINDS: readonly RecordKind[] = ['creature', 'plant', 'building', 'world', 'people', 'machine', 'mover'];
const isKind = (x: string | undefined): x is RecordKind => KINDS.some(k => k === x);
const WHERES: readonly Where[] = ['ground', 'sea', 'cloud', 'star', 'space'];
const isWhere = (x: string): x is Where => WHERES.some(w => w === x);
const isCause = (x: string): x is Cause => Object.hasOwn(CAUSES, x);
const FAR = 0.6, VARIANTS = 7;

const find = (text: string | undefined, bases: Bases): Result<DesignRecord, RecordFault> => text?.startsWith('{') ? read(text, bases) : bases.original(text ?? '');
function amount(text: string | undefined, usual: number, what: string): Result<number, RecordFault> {
  const value = text === undefined ? usual : Number(text);
  return Number.isFinite(value) ? succeeded(value) : failed({ kind: 'bad-amount', what, value });
}
function placeOf(flags: Ask['flags']): Result<Place, RecordFault> {
  const causes: Partial<Record<Cause, number>> = {}, imagined: Imagined[] = [];
  let where: Where = 'ground';
  for (const piece of String(flags.place ?? '').split(',').filter(Boolean)) {
    const [key = '', text] = piece.split('=');
    if (key === 'life' || key === 'peoples') { imagined.push(key); continue; }
    if (isWhere(key)) { where = key; continue; }
    if (!isCause(key)) return failed({ kind: 'no-handle', key });
    const value = amount(text, NaN, key);
    if (!value.ok) return value;
    causes[key] = value.value;
  }
  return succeeded({ causes, imagined, where });
}
const told = (record: DesignRecord, bases: Bases) => ({ ...descentOf(record, bases), author: record.author, recipe: written(record), numbers: Object.keys(record.numbers).length, parts: record.parts });
const tell = (made: Result<DesignRecord, RecordFault>, bases: Bases): Answer => made.ok ? succeeded(told(made.value, bases)) : made;

const ways: Readonly<Record<string, (ask: Ask, bases: Bases) => Answer>> = {
  list({ args: [, kind] }, bases) {
    const designs = isKind(kind) ? bases.ofKind(kind) : bases.originals;
    return succeeded({ count: designs.length, designs: designs.map(d => ({ id: d.id, name: d.name, kind: d.kind, author: d.author, ...d.imagined && { imagined: d.imagined }, ...d.credit && { credit: d.credit } })) });
  },
  show({ args: [, id] }, bases) {
    const found = find(id, bases);
    return found.ok ? succeeded({ ...told(found.value, bases), numbers: found.value.numbers, choices: found.value.choices, causes: found.value.causes, goesWith: found.value.goesWith }) : found;
  },
  fits({ args: [, id], flags }, bases) {
    const found = find(id, bases), place = placeOf(flags);
    if (!found.ok) return found;
    return place.ok ? succeeded(fits(found.value, place.value)) : place;
  },
  vary({ args: [, id, seedText, farText] }, bases) {
    const found = find(id, bases), seed = amount(seedText, 1, 'A seed'), far = amount(farText, FAR, 'How far');
    if (!found.ok) return found;
    if (!seed.ok) return seed;
    return far.ok ? tell(vary(found.value, seed.value, far.value, bases), bases) : far;
  },
  lend({ args: [, id, slot = '', from = '', fromSlot = slot] }, bases) {
    const found = find(id, bases);
    return found.ok ? tell(lend(found.value, slot, from, fromSlot, bases), bases) : found;
  },
  blend({ args: [, first = '', second = '', shareText, seedText] }, bases) {
    const share = amount(shareText, 0.5, 'A share'), seed = amount(seedText, 1, 'A seed');
    if (!share.ok) return share;
    return seed.ok ? tell(blend(first, second, share.value, seed.value, bases), bases) : seed;
  },
  draw({ args: [, kind, seedText], flags }, bases): Result<object, RecordFault> {
    const place = placeOf(flags), seed = amount(seedText, 1, 'A seed');
    if (!isKind(kind)) return failed({ kind: 'no-handle', key: kind ?? 'a kind' });
    if (!place.ok) return place;
    if (!seed.ok) return seed;
    const made = draw(kind, place.value, seed.value, bases);
    return made.ok ? succeeded({ ...told(made.value.record, bases), fit: fits(made.value.record, place.value), refusals: made.value.refusals }) : made;
  },
  sheet({ args: [, id, seedText, farText] }, bases) {
    const found = bases.original(id ?? ''), seed = amount(seedText, 1, 'A seed'), far = amount(farText, FAR, 'How far');
    if (!found.ok) return found;
    if (!seed.ok) return seed;
    return far.ok ? succeeded(sheetOf(found.value, seed.value, VARIANTS, far.value, bases)) : far;
  },
};

export type Told = { readonly ok: true; readonly answer: object } | { readonly ok: false; readonly says: string };
export function recordsAsked(ask: Ask, bases: Bases): Told {
  const [what = 'list'] = ask.args, way = Object.hasOwn(ways, what) ? ways[what] : undefined;
  if (!way) return { ok: false, says: `Use records ${Object.keys(ways).join(', ')}` };
  const answer = way(ask, bases);
  return answer.ok ? { ok: true, answer: answer.value } : { ok: false, says: sayFault(answer.error) };
}
