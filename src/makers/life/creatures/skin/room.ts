import { getBaseBodyDesign } from '../growth/bases';
import { CELLS_LONG, HAIRS_MOST } from './dress';
import type { Shape } from './lines';

const flesh = ({ flesh }: Shape) => { const base = flesh && getBaseBodyDesign(flesh.base); return base?.ok ? base.value.flesh : undefined; };
export const shapeCellM = (shape: Shape): number => (flesh(shape)?.cellM ?? shape.longM / CELLS_LONG) * (shape.flesh?.scale ?? 1);

export function roomOfShape(shape: Shape) {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity], hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const { pointsM, wideM, deepM } of shape.lines) {
    const thick = Math.max(...wideM, ...deepM);
    for (const p of pointsM) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, p[k]! - thick); hi[k] = Math.max(hi[k]!, p[k]! + thick); }
  }
  // source: ESTIMATE, a stride and a turned neck reach a fifth of the body beyond its resting box
  const swing = 0.2 * shape.longM;
  return { lo: lo.map(v => v - swing) as [number, number, number], hi: hi.map(v => v + swing) as [number, number, number] };
}

export const hairsOf = ({ coat: { word } }: Shape): number => word === 'fur' || word === 'felt' ? HAIRS_MOST : 0;
