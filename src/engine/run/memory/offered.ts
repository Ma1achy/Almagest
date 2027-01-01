import { arraysIn } from '../../../core/memory/text-arrays';
import type { WorkShelf } from './shelf';

type Offered = Readonly<Record<string, object>>;
let load: (() => Promise<Offered>) | undefined, all: Promise<Offered> | undefined;

// source: OURS, what is offered is made and built with the page, so its rows need no mark of the laws that they were made by, as those on the disk of a visitor do
export const offeredName = (keep: string, key: string) => `${keep}|${key}`;
const withoutLaws = (name: string) => name.slice(name.indexOf('|') + 1);

export function supplyOffered(from: () => Promise<Offered>): void { load = from; all = undefined; }

export function overOffered(shelf: WorkShelf | undefined): WorkShelf | undefined {
  if (!load) return shelf;
  const take = async (name: string) => {
    const kept = await shelf?.take(name);
    if (kept) return kept;
    const row = (await (all ??= load!()))[withoutLaws(name)];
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
