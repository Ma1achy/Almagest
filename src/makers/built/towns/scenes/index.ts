import { BoundedMap } from '../../../../core/memory/cache';
import { broken } from '../../../../core/result';
import type { LaidMaker } from '../../../shared/laid/scene';
import type { Scene } from '../ground/kit.ts';
import { buildings } from './buildings';
import type { Family } from './family';
import { worksLaid } from './laid';
import { streets } from './streets';
import { TOWN_REACH, towns } from './towns';

const FAMILIES: Readonly<Record<string, Family>> = { b: buildings, a: streets, t: towns };
export type WorkId = `${'b' | 'a' | 't'}-${string}`;
export const WORKS: readonly WorkId[] = Object.entries(FAMILIES).flatMap(([k, f]) => f.views.map(v => `${k}-${v}` as WorkId));
const NAMES: ReadonlySet<string> = new Set(WORKS);
export const isWork = (id: string): id is WorkId => NAMES.has(id);
export const farOf = (id: string): number | undefined => isWork(id) && id.startsWith('t-') ? TOWN_REACH : undefined;
const at = (id: string): [Family, string] => {
  const f = FAMILIES[id[0]!], view = id.slice(2);
  if (!f?.views.includes(view)) broken(`No picture '${id}'`);
  return [f, view];
};
export const recordOf = (id: string): ReturnType<Family['record']> => { const [f, v] = at(id); return f.record(v); };
export const seaOf = (id: string): number | undefined => { const [f, v] = at(id); return f.sea?.(v); };
export interface WorksAsk { view: string }
export interface Work { record: ReturnType<Family['record']>; scene: Scene }
const made = new BoundedMap<string, Work>(2);
export function worksOf({ view }: WorksAsk): Work {
  return made.getOrMake(view, () => {
    const [f, v] = at(view);
    return { record: f.record(v), scene: f.things(v) };
  });
}

export const worksMaker: LaidMaker<WorksAsk> = {
  version: 'works-6',
  scene: ask => {
    const w = worksOf(ask);
    return worksLaid(w.scene, w.record.at, w.record.view as { wet?: number; snow?: number }, at(ask.view)[0].flows);
  },
};
