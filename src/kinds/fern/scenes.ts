import { randF32 } from '../../core/random/rng';
import { onSite, type KindScene } from '../../engine/scene';
import { patch, type Fern, type Patch } from './index';

const u = (i: number, q: number) => randF32(17, 7004, i, q), B = 4;
const blocks: Fern[][] = Array.from({ length: B * B }, () => []);
for (let i = 0; i < 90; i++) { const x = u(i, 0), y = u(i, 1), a = Math.PI * u(i, 2); blocks[Math.floor(y * B) * B + Math.floor(x * B)]!.push({ at: [(x - 0.5) * 12, (y - 0.5) * 12, 0], turn: [0, 0, Math.sin(a), Math.cos(a)], size: 0.6 + 0.6 * u(i, 3), form: i % 4, own: u(i, 4) }); }
export const scenes: readonly KindScene<Patch, Fern>[] = [
  { name: 'a bank of ferns', items: [patch(0, onSite(0, [0, 7, 0], 0).place, blocks)!], eye: [0, -1, 1.5], to: [0, 5, 0.3], fovDeg: 50, sun: { heightDeg: 40, azimuthDeg: 240 }, like: ['living-ground-images/views/wood-autumn'] },
  // Near enough for every lobe.
  { name: 'one fern', items: [patch(0, onSite(0, [0, 0, 0], 0).place, [[{ at: [0, 0, 0], turn: [0, 0, 0, 1], size: 1, form: 0, own: 0.5 }]])!], eye: [0, -1.5, 0.9], to: [0, 0, 0.3], fovDeg: 45, sun: { heightDeg: 35, azimuthDeg: 230 } },
];
