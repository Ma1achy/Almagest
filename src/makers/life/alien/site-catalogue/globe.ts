import { GLOBES, type Globe } from '../planetary-habitats/globe.ts';
import { PLACES } from '../planetary-habitats/places.ts';
import { recordedWild as wild } from '../planetary-habitats/record.ts';
import { ABOVE_ON, HOMES } from './homes';
import type { AlienId } from './index';
import { aboveGlobe, isAbove } from '../sky/above';

const made = new Map<string, Globe | null>();
export function alienGlobe(id: AlienId): Globe | null {
  if (isAbove(id)) { let g = made.get(id); if (!g) made.set(id, g = aboveGlobe(id, HOMES[ABOVE_ON[id as keyof typeof ABOVE_ON]]!.radius)); return g; }
  const world = PLACES[id]?.world; if (!world) return null;
  let g = made.get(world); if (g === undefined) { const of = GLOBES[world]; made.set(world, g = of ? of(wild(world, { imaginedLife: true, imaginedLand: true })) : null); }
  return g;
}
type Metres = number;
type Degrees = number;
export function globeLevel(id: AlienId): Metres | null {
  const g = alienGlobe(id); if (!g) return null;
  return id === 'flood' ? -13 : ['limn', 'tethra', 'mere', 'ebb'].includes(id) ? 0 : Math.max(60, g([0, 0, 1], 1e-4).h);
}
// source: wild-worlds views.ts orbit
export const ORBITS: Readonly<Record<string, readonly [azDeg: Degrees, elDeg: Degrees, radii: number]>> = { limn: [78, 14, 4.7], tethra: [290.2, -4.3, 4.6], dyad: [60, 46, 4.5], halyard: [40, 40, 4.5], mere: [60, 42, 4.7], salina: [40, 50, 4.5], ebb: [70, 44, 4.5], nox: [60, 50, 4.5] };
export function orbitView(id: string, radiusM: Metres): { eye: [Metres, Metres, Metres]; look: [Metres, Metres, Metres]; fov: Degrees; size: [number, number]; suns: number[] } {
  const [a, e, d] = ORBITS[id]!, az = a * Math.PI / 180, el = e * Math.PI / 180, R = radiusM, t = [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)] as const, eye: [number, number, number] = [t[0] * d * R, t[1] * d * R, t[2] * d * R - R], off = 0.16;
  const giant = [Math.cos(1.6755) * Math.cos(0.4189), Math.sin(1.6755) * Math.cos(0.4189), Math.sin(0.4189)];
  return id === 'tethra' ? { eye, look: [0, 1, 2].map(i => eye[i]! + R * (0.42 * giant[i]! - 0.58 * t[i]!)) as [number, number, number], fov: 62, size: [1920, 1200], suns: [] } : { eye, look: [-t[1] * off * R, t[0] * off * R, -R - 0.02 * R], fov: 46, size: [1920, 1200], suns: [] };
}
