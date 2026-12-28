import { madeCell } from '../../../engine/run/things/made-land';
import { item, laidKind } from '../../../engine/simulate/things/laid-kind';
import { type Copy, shapesOf } from '../../../makers/built/craft/laid/shapes';
import type { Vector3 } from '../../../makers/built/craft/laid/scene';
import { middleOf } from '../../../makers/life/fauna/cast/land';
import { OSSAR, type OssarView, ossarMaker, ossarScene } from '../../../makers/life/alien/ossar';

export const ossarLaid = (ossar: OssarView) => shapesOf({ ossar }, ossarScene(ossar));
const of = (maker?: string): OssarView | undefined => OSSAR.find(v => maker === `l-${v}`);
export const ossar = laidKind('ossar', ossarMaker, {
  under: ['body'], imagined: true, sceneMs: 15000,
  wanted: s => s.spheres.some(x => of(x.land?.place?.maker)) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), v = made && of(made.maker); if (!made || !v || !made.uv(made.there(0, 0, 0))) return;
    const [x0, y0] = middleOf(v);
    const own = (x: number, y: number, z: number): Vector3 => {
      const p = made.own(made.there(x - x0, y - y0, z));
      return [p[0], p[1], p[2]];
    };
    let n = 0;
    for (const { shape, copies } of ossarLaid(v)) yield item(n++, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { shape, copies: copies.map((c): Copy => { const p = own(c.m[3]!, c.m[7]!, c.m[11]!), m = [...c.m]; m[3] = p[0]; m[7] = p[1]; m[11] = p[2]; return { m, tint: c.tint }; }) });
  },
});
