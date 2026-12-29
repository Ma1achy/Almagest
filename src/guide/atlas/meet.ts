import { byChance } from '../../makers/shared/laid/place';
import type { Planet } from '../../makers/land/planet-sites/living/record';
import type { Common } from '../../universe/common';
import { gravity, worldSeed, type Body, type StarSystem } from '../../universe/systems/record';
import { ME, RE } from './laws';
import { all, shown, type World } from './record';
import { seaWorld } from './system';
import { missing, planetOf } from './world';

// source: ESTIMATE, the share of fitting worlds on which one record stands
const RATE = 5e-3;
let held: readonly (World & { readonly rate: number })[] | undefined;
const records = () => held ??= all().filter(w => !missing(w)).map(w => ({ ...w, rate: RATE }));

const within = (x: number, of: number, factor: number) => x >= of / factor && x <= of * factor;
const gassy = (b: Body) => b.make === 'giant' || b.make === 'neptune';

export function fitsBody(w: World, system: StarSystem, b: Body): boolean {
  const kind = w.body.kind;
  if (kind === 'moon' ? b.kind !== 'moon' : kind === 'small' ? b.kind !== 'dwarf' : b.kind !== 'planet' || gassy(b) !== (kind === 'giant')) return false;
  const sun = system.bodies.filter(x => x.kind === 'star').sort((x, y) => y.mass - x.mass)[0];
  if (!sun || Math.abs(sun.temperature - w.stars[0]!.teff) > 1200) return false;
  if (kind === 'giant') return within(b.mass, w.body.mass * ME, 2.5);
  if (!within(b.mass, w.body.mass * ME, 2) || !within(b.radius, w.body.radius * RE, 1.25)) return false;
  if (Math.abs(b.warmth - (w.T + 273.15)) > 40 || seaWorld(w) !== (b.make === 'sea')) return false;
  const bar = b.air / 1e5;
  return w.air.p < 1e-3 ? bar < 1e-3 : within(bar, w.air.p, 4);
}

export interface Met {
  readonly world: World;
  readonly land: Planet;
  readonly gravityMS2: number;
}

export function landedOn(w: World, how: Pick<Common, 'imagined' | 'peoples'>): Met {
  const world = shown(w, { imaginedLife: how.imagined > 0, imaginedPeople: how.peoples > 0 });
  const land = planetOf(world);
  return { world, land: world.life ? { ...land, imagined: world.seed } : land, gravityMS2: gravity({ mass: w.body.mass * ME, radius: w.body.radius * RE } as Body) };
}

export const metShare = (how: Common): number => how.systems?.['atlas-worlds.met'] ?? 1;

export function atlasOn(system: StarSystem, body: Body, how: Common): Met | null {
  if (body.kind === 'star' || body.kind === 'comet') return null;
  const found = byChance(worldSeed(system, body), body.id, records(), w => (w.honesty !== 'invented' || how.imagined > 0) && fitsBody(w, system, body), metShare(how));
  return found && landedOn(found, how);
}
