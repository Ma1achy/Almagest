import { failed, succeeded, type Result } from '../../core/result';
import { surfaceOf } from '../star-systems/scene';
import { globeOf } from '../../makers/land/planet-sites/living/ground/relief';
import { watersWorldOf } from '../../kinds/land/planet/living/sea/waters-of';
import { EARTH_HEAT_WM2 } from '../../makers/land/waters/face';
import { chooseWorldLiquid, type LiquidKind } from '../../makers/land/waters/liquids';
import { sayWatersFault, watersAsked } from '../../makers/land/waters/verb';
import type { Moment } from '../../universe/time/clock';
import type { Body, StarSystem } from '../../universe/systems/record';
import type { VerbFault } from '../plug/contract';

const refused = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });

function liquidOf(system: StarSystem, body: Body): LiquidKind | 'none' | 'not in yet' {
  const { planet } = surfaceOf(system, body);
  if (!planet || planet.giant) return 'not in yet';
  return chooseWorldLiquid({ warmthK: planet.warmth, localWarmthK: planet.warmth, pressurePa: planet.pressure, waterShare: planet.water, saltGKg: planet.solution?.saltGKg ?? 34.8,
    gases: planet.gases, hazeKind: planet.hazeKind, geothermalHeatWm2: planet.tectonics?.heat ?? EARTH_HEAT_WM2 })?.kind ?? 'none';
}

export function waterAsked(system: StarSystem | undefined, moment: Moment, [action = 'worlds', named, ...rest]: readonly string[], flags: Readonly<Record<string, unknown>>): Result<object, VerbFault> {
  if (!system) return refused('Visit a star first with go star');
  const worlds = system.bodies.filter(b => b.kind !== 'star');
  if (action === 'worlds') return succeeded({ worlds: worlds.map(b => ({ id: b.id, name: b.name, liquid: liquidOf(system, b) })) });
  const body = worlds.find(b => b.id.toLowerCase() === named?.toLowerCase());
  if (!body) return refused('Name a world of this star: water ' + action + ' BODY. water worlds lists them');
  const { planet } = surfaceOf(system, body);
  if (!planet || planet.giant) return refused('Water on this kind of world is not in yet');
  const world = watersWorldOf({ planet, globe: globeOf(planet, body.radius), radiusM: body.radius, system, bodyId: body.id });
  const told = watersAsked({ args: [action, ...rest], flags, moment, world });
  return told.ok ? succeeded(told.value) : refused(sayWatersFault(told.error));
}
