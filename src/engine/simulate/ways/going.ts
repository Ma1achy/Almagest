import type { PlaceContext, Cell } from '../../run/things/kind';
import type { Item, Place } from '../../../makers/shared/records/things';
import type { BodyScene } from '../worlds/scene';
import type { LaidRecord } from '../../../makers/shared/records/things';

const settings = { laid: { default: '' as string, help: 'The records of the scene shown (BodyScene.laid), in words' } };
interface Told { seed: number; sunWm2: number; shade: number }
export function going<R, P>(id: string, make: (n: number, place: Place, told: Told) => Item<R, P> | null) {
  return {
    settings,
    wanted: (s: BodyScene) => { const mine = s.laid?.filter(l => l.kind === id); return mine?.length ? { laid: JSON.stringify(mine) } : null; },
    place: { layers: [{ cellM: 1e9, reachM: 6e8 }], *items(ctx: PlaceContext<{ laid: string }>, cell: Cell): Iterable<Item<R, P>> {
      if (!ctx.settings.laid || cell.at[0] !== 0) return;
      let n = 0;
      for (const l of JSON.parse(ctx.settings.laid) as LaidRecord[]) {
        const k = n++;
        if (l.body !== ctx.body?.id) continue;
        const item = make(k, { frame: cell.frame.replace(/\/ground$/, ''), offset: [...l.offset], turn: l.turn, ...l.way && { way: l.way } } as Place, JSON.parse(l.line) as Told);
        if (item) yield item;
      }
    } },
  };
}
