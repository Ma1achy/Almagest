import { onSite, type KindScene } from '../../engine/scene';
import type { Copy, Lot } from './index';

const tall = 22, wide = 14, turns = [0, 1.9, 3.7], at = [[-9, 0], [0, 6], [10, 2]] as const;
/** Three of the lake's conifers. The old picture itself is the place crag-lake (land-makers/views-crags.json), whose things take a minute to lay. */
const lot: Lot = { place: 'lake', mesh: -1, leaf: true, low: [-0.2, -0.2, -0.05], high: [0.2, 0.2, 1], sent: [0.2, 0.2, 0.2], longM: tall, seenM: 9000, reachM: 40 };
const copies: Copy[] = at.map(([x, y], i) => { const c = Math.cos(turns[i]!), s = Math.sin(turns[i]!); return { a: [c * wide, -s * wide, 0, x], b: [s * wide, c * wide, 0, y], c: [0, 0, tall, 0], tint: [0.08, 0.12, 0.05] }; });
export const scenes: readonly KindScene<Lot, Copy>[] = [
  { name: 'three conifers', items: [{ ...onSite(0, [0, 0, 0], lot), pieces: copies, groups: [{ count: 3, at: [0, 3, 8], reachM: 36 }] }], eye: [0, -40, 3], to: [0, 0, 10], fovDeg: 40, sun: { heightDeg: 40, azimuthDeg: 236 }, like: ['crags-images/final/lake-3024'] },
];
