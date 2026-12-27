/** Houses of the thinking kin on a world where the great dying never came (src/makers/alien/ossar/index.ts). Imagined: only where a world's land is their place. */
import { madeCell } from '../../engine/things/made-land';
import { type Copy, item, laidKind, shapesOf } from '../../makers/craft/laid/kind';
import type { V3 } from '../../makers/craft/laid/scene';
import { middleOf } from '../../makers/fauna/cast/land';
import { OSSAR, type OssarView, ossarMaker, ossarScene } from '../../makers/alien/ossar';

export const ossarLaid = (ossar: OssarView) => shapesOf({ ossar }, ossarScene(ossar));
const of = (maker?: string): OssarView | undefined => OSSAR.find(v => maker === `l-${v}`);
export const ossar = laidKind('ossar', ossarMaker, {
  under: ['body'], imagined: true, sceneMs: 15000,
  wanted: s => s.spheres.some(x => of(x.land?.place?.maker)) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), v = made && of(made.maker); if (!made || !v || !made.uv(made.there(0, 0, 0))) return;
    const [x0, y0] = middleOf(v), own = (x: number, y: number, z: number) => made.own(made.there(x - x0, y - y0, z)) as unknown as V3; let n = 0;
    for (const { shape, copies } of ossarLaid(v)) yield item(n++, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { shape, copies: copies.map((c): Copy => { const p = own(c.m[3]!, c.m[7]!, c.m[11]!), m = [...c.m]; m[3] = p[0]; m[7] = p[1]; m[11] = p[2]; return { m, tint: c.tint }; }) });
  },
});
