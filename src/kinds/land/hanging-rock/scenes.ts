import { noteFault } from '../../../core/workers/spawn';
import { onSite, type KindScene } from '../../../engine/run/things/scene';
import { columnsIn, item, type Column } from './index';

const put = (site: string, box: readonly [number, number, number, number]) => { const all = columnsIn(site, box);
  if (!all.ok) { noteFault(`No overhang at '${all.error.id}'. Leaving it out.`, all.error.kind); return []; }
  return all.value.map((c, n) => ({ ...item(n, '', c), place: onSite(n, [(c.i + 0.5) * 16, (c.j + 0.5) * 16, (c.low + c.high) / 2], 0).place as never })); };
export const scenes: readonly KindScene<Column>[] = [
  { name: 'arch', get items() { return put('arch', [-48, -16, 48, 16]); }, eye: [0, -60, 14], to: [0, 0, 20], fovDeg: 50, sun: { heightDeg: 25, azimuthDeg: 218 }, like: ['landforms-dry-images/arch'] },
];
