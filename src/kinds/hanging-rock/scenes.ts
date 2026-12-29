import { onSite, type KindScene } from '../../engine/scene';
import { columnsIn, item, type Column } from './index';

const put = (site: string, box: readonly [number, number, number, number]) => { const all = columnsIn(site, box); return all.map((c, n) => ({ ...item(n, '', c), place: onSite(n, [(c.i + 0.5) * 16, (c.j + 0.5) * 16, (c.low + c.high) / 2], 0).place as never })); };
export const scenes: readonly KindScene<Column>[] = [
  // The old pictures themselves are the places dry-arch, dry-hoodoos and water-arch-low (photometric/body/land/views.ts).
  { name: 'arch', get items() { return put('arch', [-48, -16, 48, 16]); }, eye: [0, -60, 14], to: [0, 0, 20], fovDeg: 50, sun: { heightDeg: 25, azimuthDeg: 218 }, like: ['landforms-dry-images/arch'] },
];
