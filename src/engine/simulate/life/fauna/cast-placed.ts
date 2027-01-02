import { placedAnimal } from './placement';
import { madeCell, recordedCell } from '../../../run/things/ground/made';
import { type Placing, after } from './kind';
import { CASTS } from '../../../../makers/life/fauna/cast/casts';
import { castAt, middleOf } from '../../../../makers/life/fauna/cast/land';
import { castItems } from './cast-scenes';

const of = (maker: string | undefined, imagined: boolean): string | undefined => { const c = maker && castAt(maker); return c && !!CASTS[c]!.imagined === imagined ? c : undefined; };
export const placedCasts = (imagined: boolean): Placing & { place: NonNullable<Placing['place']> } => ({
  wanted: s => s.spheres.some(x => of(x.land?.place?.maker, imagined)) ? {} : null,
  place: { layers: [{ cellM: 1500, reachM: 4000, early: (body, cell) => !!of(recordedCell(body, cell)?.maker, imagined) }], *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), cast = made && of(made.maker, imagined); if (!made || !cast) return;
    const [x0, y0] = middleOf(cast); let n = 0;
    for (const { being, at: [x, y, z], turn } of castItems(cast)) { const k = n++, p = made.there(x - x0, y - y0, z); if (made.uv(p)) yield* placedAnimal(k, { frame: cell.frame, offset: [...p] as [number, number, number], turn: after(made.turn, turn) }, being, { seenM: 4000 }); }
  } },
});
