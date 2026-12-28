import { randF32 } from '../../../core/random/rng';
import { onSite, type KindScene } from '../../../engine/run/things/scene';
import { RIVER } from '../../../makers/life/flora/herbs/wants';
import { bed, type Bed, type Herb } from './index';
import { DAWN_VIEW, dawnIsles } from '../../../makers/land/local-ground/isles/dawn';
import { hanging } from '../../../makers/land/local-ground/isles/strands';
import type { PlantId } from '../../../makers/life/flora/herbs/records';

const u = (i: number, q: number) => randF32(23, 7105, i, q);
const some = (q: number, id: PlantId, n: number, wide: number, deep: number, y = 0) => bed(q, id, onSite(q, [0, 0, 0], 0).place, [Array.from({ length: n }, (_, i): Herb => { const k = q * 512 + i, a = Math.PI * u(k, 2); return { at: [(u(k, 0) - 0.5) * wide, y + (u(k, 1) - 0.5) * deep, 0], turn: [0, 0, Math.sin(a), Math.cos(a)], size: 0.75 + 0.5 * u(k, 3), form: Math.floor(3 * u(k, 4)), own: u(k, 5) }; })], 1e3)!;
const one = (q: number, id: PlantId, x: number) => bed(q, id, onSite(q, [0, 0, 0], 0).place, [[{ at: [x, 0, 0], turn: [0, 0, 0, 1], size: 1, form: 0, own: 0.5 }]], 1e3)!;
const river = Object.keys(RIVER) as PlantId[];
export const scenes: readonly KindScene<Bed, Herb>[] = [
  { name: 'plants of a river bank', items: river.filter(id => id !== 'water-lily').map((id, q) => some(q, id, ({ sward: 240, meadow: 200, reed: 70 } as Record<string, number>)[id] ?? 14, 9, id === 'reed' || id === 'cattail' ? 2 : 6, id === 'reed' || id === 'cattail' ? 5 : 0)), eye: [0, -5, 1.6], to: [0, 3, 0.6], fovDeg: 50, sun: { heightDeg: 24, azimuthDeg: 240 }, like: ['cinematic-light-images/early/river-dusk', 'living-places-images/river'] },
  { name: 'each river plant beside the next', items: river.map((id, q) => one(q, id, (q - 6.5) * 0.9)), eye: [0, -9, 1.5], to: [0, 0, 0.8], fovDeg: 60, sun: { heightDeg: 40, azimuthDeg: 220 } },
  { name: 'iris and loosestrife near by', items: [some(0, 'iris', 6, 0.8, 0.6), some(1, 'loosestrife', 4, 1, 0.6, 0.4)], eye: [0, -1.6, 0.8], to: [0, 0, 0.6], fovDeg: 45, sun: { heightDeg: 30, azimuthDeg: 230 } },
  { name: 'strands of floating land at dawn', get items() { return dawnIsles().filter(i => Math.hypot(...i.c) - i.R < 3500).flatMap(hanging).flatMap((h, n) => bed(n, h.plant as PlantId, onSite(n, h.mid, 0).place as never, [h.all], h.seenM) ?? []); }, ...DAWN_VIEW, like: ['alien-lands-images/views/dawn'] },
];
