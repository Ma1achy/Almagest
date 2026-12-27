import { onSite, type KindScene } from '../../engine/scene';
import { type Copy, type Thing, item } from '../../makers/craft/laid/kind';
import type { Home } from '../../makers/alien/life-core/genome.ts';
import { landFrom } from '../../makers/alien/wild/claim';
import type { LandName } from '../../makers/alien/wild/needs';
import { formOf } from '../../makers/alien/wild/form';

/** Plants of one land side by side on a level site, as one world has them: the first form of each sort that is so high, and then its sister's. The land itself, on a generated world, is opened by its landing (ui/place/index.ts). */
function sheet(name: LandName, seed: number, home: Partial<Home>, lowM: number, highM: number, sun: KindScene['sun'], like?: string): KindScene<Thing, Copy> {
  const key = { name, seed, home: { seed: seed % 1e6, g: 0.8, air: 1.2, T: 8, wet: 0.7, wind: 0.3, star: 5600, light: 1, ...home } }; let made: ReturnType<typeof item>[] | undefined, wide = 0; const at = (x: number, y: number, z: number): readonly [number, number, number] => (all(), [x * wide, y * wide, z * wide]);
  const all = () => made ??= landFrom(key).sorts.flatMap((s, q) => s.g.size >= lowM && s.g.size < highM ? [{ q, size: s.g.size }] : []).map(({ q, size }, n) => { const f = formOf(key, q, n % 3), x = wide + size * 0.7; wide = x + size * 0.7; return item(n, onSite(n, [x, 0, 0], 0).place as never, { shape: f.shape, copies: [{ m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], tint: [1, 1, 1] }] }, undefined, f.lamp ? [f.lamp] : undefined); });
  return { name: `${name}, plants of ${lowM} to ${highM} m`, get items() { return all(); }, get eye() { return at(0.5, -1.1, 0.35); }, get to() { return at(0.5, 0, 0.12); }, fovDeg: 40, sun, ...like && { like: [like] } };
}
const LOW = { heightDeg: 8, azimuthDeg: 200 }, DAY = { heightDeg: 40, azimuthDeg: 160 };
export const scenes: readonly KindScene<Thing, Copy>[] = [
  sheet('salina', 11, { wet: 0.5, star: 6000 }, 0, 2, DAY, 'wild-worlds-images/worlds/salina-eye'),
  sheet('sel', 12, { star: 6600, T: -4 }, 0, 9, LOW, 'alien-lands-images/views/world-sel'),
  { ...sheet('ebb', 13, {}, 5, 60, DAY, 'wild-worlds-images/worlds/ebb-eye'), heavy: true },
  { ...sheet('fungus', 14, { g: 0.6 }, 1, 30, DAY), heavy: true },
  { ...sheet('limn', 15, { star: 3100 }, 5, 60, LOW, 'wild-worlds-images/worlds/limn-eye'), heavy: true },
];
