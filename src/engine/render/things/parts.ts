import type { DrawnCopies } from '../crowds/drawn-copies';
import { INSTANCE_WORDS, type PackedInstances } from '../crowds/types';
import type { Side } from '../../run/level/gives-way';
import type { Awaiting, SolidForm, SolidItem, SolidProgram } from './scene';
import type { LaidForms } from './store.gpu';
import type { Comings } from '../../run/level/comings';
import type { Passing } from '../../run/level/passing';

const FORM_WORD = 16;
// source: ESTIMATE, all shade of the meadow in one pass, some 40 million triangles by the count of the twin, held an M3 for more than 100 ms
const MOST_TRIANGLES_PER_PASS = 1_000_000;
// source: OURS, the counts are a few pictures old, in which an eye that walks brings this much more
const SINCE = 1.25;

export function copiesOf({ data, count }: PackedInstances): readonly number[] {
  const words = new Uint32Array(data.buffer, data.byteOffset, count * INSTANCE_WORDS), copies: number[] = [];
  for (let i = FORM_WORD; i < words.length; i += INSTANCE_WORDS) copies[words[i]!] = (copies[words[i]!] ?? 0) + 1;
  return copies;
}

export function formsThatPass(forms: readonly Pick<SolidForm, 'program'>[], archetypes: readonly { readonly lods: readonly { readonly resident: boolean }[] }[], passes: readonly ('coming' | boolean)[]): readonly boolean[] {
  return archetypes.map(({ lods }, at) => passes[forms[at]!.program] !== 'coming' && lods.some(({ resident }) => resident));
}

export function hasForm({ placed }: Pick<SolidItem, 'placed'>, standing: readonly boolean[]): boolean {
  const words = new Uint32Array(placed.buffer, placed.byteOffset, placed.length);
  for (let i = FORM_WORD; i < words.length; i += INSTANCE_WORDS) if (standing[words[i]!]) return true;
  return false;
}

export type Takes = (item: Pick<SolidItem, 'key'>, side: Side) => boolean;
// source: run/things/items.ts, the key of a thing is its cell, its kind and its number
export function takersReady(programs: readonly SolidProgram[], passes: readonly ('coming' | boolean)[], awaiting: Awaiting): Takes {
  const at = new Map(programs.map(({ id }, n) => [id, n] as const));
  return ({ key }, side) => {
    const parts = key.split('|'), kind = parts.at(-2)!, takers = programs[at.get(kind) ?? -1]?.givesWay?.[side];
    if (!takers?.length) return true;
    return !awaiting.get(`${kind}|${parts.slice(0, -2).join('|')}`)?.includes(side) && takers.every(taker => { const n = at.get(taker.kind); return n === undefined || passes[n] !== 'coming'; });
  };
}

export function stepThings(comings: Comings<SolidItem>, here: readonly SolidItem[], standing: readonly boolean[], passes: boolean, passing: Passing | undefined, mayGo?: (item: SolidItem) => boolean): void {
  const stand = new Set(Array.from(comings.standing(), item => item.frame));
  comings.step(here.flatMap(item => hasForm(item, standing) ? [[item.key, item] as const] : []), item => !stand.has(item.frame), passes, passing, mayGo);
}

export function drawParts(buckets: LaidForms['buckets'], copies: readonly number[], drawn?: Pick<DrawnCopies, 'of'>, mostTriangles = MOST_TRIANGLES_PER_PASS): readonly (readonly number[])[] {
  const parts: number[][] = [[]];
  let triangles = 0, at = -1, level = 0, form: SolidForm | undefined;
  buckets.forEach((bucket, i) => {
    if (bucket.form !== form) { form = bucket.form; at++; level = 0; }
    const placed = copies[at] ?? 0, seen = drawn?.of(at, level++);
    if (!placed || !bucket.corners) return;
    // source: cr_pick_bucket in crowds/visibility/cull.wgsl, a copy is drawn at one level alone; which one is known once the chip has counted
    const own = Math.min(placed, seen === undefined ? placed : Math.ceil(SINCE * seen)) * bucket.corners / 3;
    if (triangles && triangles + own > mostTriangles) { parts.push([]); triangles = 0; }
    triangles += own;
    parts.at(-1)!.push(i);
  });
  return parts;
}
