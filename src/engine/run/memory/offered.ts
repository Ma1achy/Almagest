import type { WorkShelf } from './shelf';

type Offered = Readonly<Record<string, object>>;
let load: (() => Promise<Offered>) | undefined, all: Promise<Offered> | undefined;

export function supplyOffered(from: () => Promise<Offered>): void { load = from; all = undefined; }

export function overOffered(shelf: WorkShelf | undefined): WorkShelf | undefined {
  if (!load) return shelf;
  const take = async (name: string) => await shelf?.take(name) ?? (await (all ??= load!()))[name];
  const give: WorkShelf['give'] = (name, made, cost) => shelf?.give(name, made, cost);
  return { take, give, async through(name, make, cost) {
    const had = await take(name);
    if (had) return had;
    const made = await make();
    give(name, made, cost?.(made));
    return made;
  } };
}
