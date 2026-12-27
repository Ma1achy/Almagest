import { attempt } from '../../core/result';
import { storageFault } from '../../names/saving/fault';
import { validMoment } from '../../universe/time/clock';
import type { SavedWorldView as SavedView } from '../../session/world-face';

export const LEFT = 'almagest.left';
export interface Left { made: number; view: SavedView }

export const readView = (v: unknown): SavedView | undefined => { const x = v as SavedView | null; return x && typeof x === 'object' && typeof x.hash === 'string' && x.hash.length < 2 ** 20 && validMoment(x.moment) ? x : undefined; };

export function readLeft(store: Pick<Storage, 'getItem'> | undefined): Left | null {
  const read = attempt(() => JSON.parse(store?.getItem(LEFT) ?? 'null') as Left | null, storageFault);
  const x = read.ok ? read.value : null, view = readView(x?.view);
  return view ? { made: Number.isSafeInteger(x!.made) ? x!.made : 0, view } : null;
}
