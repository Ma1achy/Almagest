import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { draw } from '../../../core/random/chain';
import { galaxySeed, starPlace, type StarPlace } from '../../../universe/address';
import { webCentreMpc, webRadiusMpc } from '../../flight/web';
import type { GalaxyWish } from '../../galaxy/search';
import places from './places.json';

// source: ESTIMATE, in distances of the Sun from the middle of its galaxy, the quiet disc outside the bright inner arms
const QUIET = [1, 1.3] as const;

export interface DesignPlace { readonly seed: number; readonly at: Readonly<Vec3>; readonly reachM: number }
export interface DesignHome { readonly wish: GalaxyWish; readonly spot: Vec3 }

export const designSeed = (name: string, seed: number) => galaxySeed(seed, { scene: name, seed });

export function starOfDesign(name: string): StarPlace | undefined {
  const recorded: Readonly<Record<string, readonly number[]>> = places;
  if (!Object.hasOwn(recorded, name)) return;
  const [seed, x, y, z] = recorded[name]!;
  return starPlace(seed!, [x!, y!, z!]);
}

export function designHome(name: string, { seed: own, at: [x, y, z] }: Pick<DesignPlace, 'seed' | 'at'>): DesignHome {
  const seed = designSeed(name, own), turn = 2 * Math.PI * draw(seed, 'chain.place'), out = QUIET[0] + (QUIET[1] - QUIET[0]) * draw(seed, 'chain.place', 1);
  const spot: Vec3 = [out * (x * Math.cos(turn) - y * Math.sin(turn)), out * (x * Math.sin(turn) + y * Math.cos(turn)), z];
  const fromMpc = webCentreMpc.map((at, axis) => at + webRadiusMpc * (2 * draw(seed, 'chain.group', axis) - 1) / Math.sqrt(3)) as Vec3;
  return { wish: { start: 'spiral', fromMpc }, spot };
}

export interface HomedDesign { readonly name: string; readonly home: DesignHome; readonly reachM: number }
let homed: readonly HomedDesign[] | undefined;
export function homedDesigns() {
  return homed ??= Object.entries(places).map(([name, [seed, x, y, z, reachM]]) =>
    ({ name, reachM: reachM!, home: designHome(name, { seed: seed!, at: [x!, y!, z!] }) }));
}
