/** How a kind of craft comes into a scene: by the records laid for it (engine/worlds/scene.ts `LaidRecord`), each going round its world in the world's frame that does not turn with it. */
import type { Item, Place, PlaceContext, Cell } from '../../engine/kind';
import type { BodyScene, LaidRecord } from '../../engine/worlds/scene';

const settings = { laid: { default: '' as string, help: 'The records of the scene shown (BodyScene.laid), in words' } };
interface Told { seed: number; sunWm2: number; shade: number }
export function going<R, P>(id: string, make: (n: number, place: Place, told: Told) => Item<R, P>) {
  return {
    settings,
    wanted: (s: BodyScene) => { const mine = s.laid?.filter(l => l.kind === id); return mine?.length ? { laid: JSON.stringify(mine) } : null; },
    // One cell has them all: the first side of the cube over the ground.
    place: { layers: [{ cellM: 1e9, reachM: 6e8 }], *items(ctx: PlaceContext<{ laid: string }>, cell: Cell): Iterable<Item<R, P>> {
      if (!ctx.settings.laid || cell.at[0] !== 0) return;
      let n = 0; for (const l of JSON.parse(ctx.settings.laid) as LaidRecord[]) { const k = n++; if (l.body === ctx.body?.id) yield make(k, { frame: cell.frame.replace(/\/ground$/, ''), offset: [...l.offset], turn: l.turn, ...l.way && { way: l.way } } as Place, JSON.parse(l.line) as Told); }
    } },
  };
}
