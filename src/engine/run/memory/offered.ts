import { arraysIn } from '../../../core/memory/text-arrays';
import type { WorkShelf } from './shelf';

type Offered = Readonly<Record<string, object>>;
type Load = () => Promise<Offered>;
let load: readonly Load[] = [], held = new Map<Load, Promise<Offered>>();

// source: OURS, what is offered is made and built with the page, so its rows need no mark of the laws that they were made by, as those on the disk of a visitor do
export const offeredName = (keep: string, key: string) => `${keep}|${key}`;
const withoutLaws = (name: string) => name.slice(name.indexOf('|') + 1);

// source: OURS, the small file that an opening asks for first is looked through before the large one is fetched
export function supplyOffered(...from: Load[]): void { load = from; held = new Map(); }
const rowsOf = (from: Load) => {
  let rows = held.get(from);
  if (!rows) held.set(from, rows = from());
  return rows;
};
async function offeredRow(name: string): Promise<object | undefined> {
  for (const from of load) {
    const row = (await rowsOf(from))[name];
    if (row) return row;
  }
  return undefined;
}

export function overOffered(shelf: WorkShelf | undefined): WorkShelf | undefined {
  if (!load.length) return shelf;
  const take = async (name: string) => {
    const kept = await shelf?.take(name);
    if (kept) return kept;
    const row = await offeredRow(withoutLaws(name));
    return row && arraysIn(row) as object;
  };
  const give: WorkShelf['give'] = (name, made, cost) => shelf?.give(name, made, cost);
  return { take, give, async through(name, make, cost) {
    const had = await take(name);
    if (had) return had;
    const made = await make();
    give(name, made, cost?.(made));
    return made;
  } };
}
