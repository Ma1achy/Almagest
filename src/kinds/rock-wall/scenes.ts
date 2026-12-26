import { onSite, type KindScene } from '../../engine/scene';
import { item, tilesOf, type Tile } from './index';

const near = (x: number, y: number, r: number) => tilesOf('valley').filter(t => Math.hypot(t.mid[0] - x, t.mid[1] - y) < r), put = (all: readonly Tile[]) => all.map((t, n) => item(n, onSite(n, t.mid, 0).place as never, t));
export const scenes: readonly KindScene<Tile>[] = [
  // The right hand wall of the old picture, by its camera. The whole valley is the place `valley` (tools/kinds/site.ts, `maker`).
  { name: 'wall of the wet valley', get items() { return put(near(450, 700, 700)); }, eye: [0, 0, 25.4], to: [300, 700, 180], fovDeg: 50, sun: { heightDeg: 31, azimuthDeg: 218 }, like: ['cinematic-light-images/early/wet-valley', 'photo-real-images/valley'] },
];
