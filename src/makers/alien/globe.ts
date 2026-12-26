/** The nine worlds of wild-worlds as whole globes (makers/alien/old/wild-worlds/globe.ts): heights, seas and colours of the ground everywhere, by the causes that made the place, which stands on them at the top. Clouds are the engine's own. */
import { GLOBES, type Globe } from './old/wild-worlds/globe.ts';
import { PLACES } from './old/wild-worlds/places.ts';
import { wild } from './old/wild-worlds/record.ts';
import { ABOVE_ON, HOMES } from './homes';
import type { AlienId } from './places';
import { aboveGlobe, isAbove } from './above';

const made = new Map<string, Globe | null>();
export function alienGlobe(id: AlienId): Globe | null {
  if (isAbove(id)) { let g = made.get(id); if (!g) made.set(id, g = aboveGlobe(id, HOMES[ABOVE_ON[id as keyof typeof ABOVE_ON]]!.radius)); return g; }
  const world = PLACES[id]?.world; if (!world) return null;
  let g = made.get(world); if (g === undefined) { const of = GLOBES[world]; made.set(world, g = of ? of(wild(world, { imaginedLife: true, imaginedLand: true })) : null); }
  return g;
}
/** Level of the place on its globe, m: its sea is the globe's, and a dry one stands as high as the globe is there. */
export function globeLevel(id: AlienId): number | null {
  const g = alienGlobe(id); if (!g) return null;
  return id === 'flood' ? -13 : ['limn', 'tethra', 'mere', 'ebb'].includes(id) ? 0 : Math.max(60, g([0, 0, 1], 1e-4).h);
}
/** Where the pictures of whole worlds were made from: bearing and height over the place, degrees, seen from the middle of the globe, and how far, radii (views.ts `orbit`). */
export const ORBITS: Readonly<Record<string, readonly [az: number, el: number, radii: number]>> = { limn: [78, 14, 4.7], tethra: [290.2, -4.3, 4.6], dyad: [60, 46, 4.5], halyard: [40, 40, 4.5], mere: [60, 42, 4.7], salina: [40, 50, 4.5], ebb: [70, 44, 4.5], nox: [60, 50, 4.5] };
/** Eye, look and field of such a picture, on the place's axes, m. */
export function orbitView(id: string, radiusM: number): { eye: [number, number, number]; look: [number, number, number]; fov: number; size: [number, number]; suns: number[] } {
  const [a, e, d] = ORBITS[id]!, az = a * Math.PI / 180, el = e * Math.PI / 180, R = radiusM, t = [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)] as const, eye: [number, number, number] = [t[0] * d * R, t[1] * d * R, t[2] * d * R - R], off = 0.16;
  // Tethra is seen with its giant beside it.
  const giant = [Math.cos(1.6755) * Math.cos(0.4189), Math.sin(1.6755) * Math.cos(0.4189), Math.sin(0.4189)];
  return id === 'tethra' ? { eye, look: [0, 1, 2].map(i => eye[i]! + R * (0.42 * giant[i]! - 0.58 * t[i]!)) as [number, number, number], fov: 62, size: [1920, 1200], suns: [] } : { eye, look: [-t[1] * off * R, t[0] * off * R, -R - 0.02 * R], fov: 46, size: [1920, 1200], suns: [] };
}
