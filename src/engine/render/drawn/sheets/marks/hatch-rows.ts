import { project, type Camera } from '../../lines/camera';
import { HATCH_FLAT, HATCH_PEN } from '../../lines/galaxy/lanes';
import type { VectorRow } from '../../lines/parts';
import type { RibbonDesc } from './ribbons';

export function hatchRows(R: RibbonDesc, cam: Camera): VectorRow[] {
  const z = cam.zoom;
  return R.lanes.hatches.map((h) => {
    const qa = project(h.a, cam);
    const qb = project(h.b, cam);
    const dx = qb[0] - qa[0];
    const dy = qb[1] - qa[1];
    const dl = Math.hypot(dx, dy);
    const d0x = dl === 0 ? 1 : dx / dl;
    const d0y = dl === 0 ? 0 : dy / dl;
    const cd = Math.cos(h.dAng);
    const sd = Math.sin(h.dAng);
    const ux = d0x * cd - d0y * sd;
    const uy = d0x * sd + d0y * cd;
    const on = h.offN * z;
    const oy = h.offY * z;
    const of = h.offF * z;
    const L = h.len * z;
    const Lf = L * HATCH_FLAT;
    return {
      atlas: 'penlines',
      tile: h.tile,
      x: qa[0] + -d0y * on + ux * of,
      y: qa[1] + d0x * on + oy + uy * of,
      m: [ux * L, uy * L, -(uy * Lf), ux * Lf],
      ps: HATCH_PEN,
      alpha: 1,
    };
  });
}
