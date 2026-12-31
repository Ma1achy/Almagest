import { failed, succeeded, type Result } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { planetOf } from '../deep-field/dated-surface';
import type { Moment } from '../../universe/time/clock';
import { EARTH_HEAT_WM2 } from '../../makers/land/waters/face';
import { chooseWorldLiquid, type LiquidKind } from '../../makers/land/waters/liquids';
import { sayWatersFault, waterMoment, watersAsked } from '../../makers/land/waters/verb';
import { dirAsked } from '../../search/place-asked';
import type { PlaceAsked, Take } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { Body, StarSystem } from '../../universe/systems/record';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { watersAtDate } from './face';

const refused = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });

function liquidOf(system: StarSystem, body: Body, moment: Moment): LiquidKind | 'none' | 'not in yet' {
  const planet = planetOf(system, body, moment);
  if (!planet || planet.giant) return 'not in yet';
  return chooseWorldLiquid({ warmthK: planet.warmth, localWarmthK: planet.warmth, pressurePa: planet.pressure, waterShare: planet.water, saltGKg: planet.solution?.saltGKg ?? 34.8,
    gases: planet.gases, hazeKind: planet.hazeKind, geothermalHeatWm2: planet.tectonics?.heat ?? EARTH_HEAT_WM2 })?.kind ?? 'none';
}

export async function waterAsked({ system, moment, args: [action = 'worlds', named, ...rest], flags, take, address }: VerbAsk): Promise<Result<object, VerbFault>> {
  if (action === 'worlds') {
    if (!system) return refused('Visit a star first with go star');
    const worlds = system.bodies.filter(b => b.kind !== 'star');
    return succeeded({ worlds: worlds.map(b => ({ id: b.id, name: b.name, liquid: liquidOf(system, b, moment) })) });
  }
  const place = waterPlace(named, address, system);
  if (!place.ok) return place;
  const date = waterMoment(flags.at, moment);
  if (!date.ok) return refused(sayWatersFault(date.error));
  const asked = { address: place.value, moment: date.value };
  if (action === 'supply') return supplyAsked(take, asked, named ?? '', rest, flags.distance);
  const face = await watersAtDate(take, asked);
  if (!face.ok) return face;
  const light = action === 'light' ? await (await import('./light')).openWaterLight(take, asked) : succeeded(undefined);
  if (!light.ok) return light;
  const { at: _at, ...remainingFlags } = flags;
  const told = watersAsked({ args: [action, ...rest], flags: remainingFlags, moment: date.value, face: face.value, lightAt: light.value });
  if (told.ok) return succeeded({ address: place.value, momentTicks: String(date.value), ...told.value });
  return told.error.kind === 'surface-forcing' ? failed(told.error.cause) : refused(sayWatersFault(told.error));
}

async function supplyAsked(
  take: Take, asked: PlaceAsked, named: string, spot: readonly string[], distance: string | undefined,
): Promise<Result<object, VerbFault>> {
  const waters = await atPlace(take, 'waters', asked);
  if (!waters.ok) return waters;
  const missing = failed({ kind: 'part-not-in-yet', what: 'freshwater supply at this date' } as const);
  if (spot.length > 0) {
    const dir = dirAsked(spot);
    if (!dir.ok) return dir;
    const access = waters.value.accessAt?.({ direction: [...dir.value], cellM: Number(distance ?? 0.5) }) ?? missing;
    return access.ok ? succeeded({ address: asked.address, ...access.value }) : access;
  }
  const regional = placeParts(named);
  const survey = await waters.value.supply?.() ?? missing;
  if (!survey.ok || !regional.ok || !regional.value.ground) return survey;
  const found = survey.value.regions.find(region => region.address === named);
  return found ? succeeded({ ...found, moment: survey.value.moment })
    : refused('Choose one of the ground regions listed by water supply for this body');
}

function waterPlace(named: string | undefined, here: string | null, system: StarSystem | undefined): Result<string, VerbFault> {
  const explicit = placeParts(named ?? '');
  if (explicit.ok && explicit.value.star && explicit.value.body) {
    const { galaxy, star, body } = explicit.value;
    return succeeded(placeKey({ galaxy, star, body }));
  }
  const body = system?.bodies.find(b => b.kind !== 'star' && b.id.toLowerCase() === named?.toLowerCase());
  if (!body) return refused('Give a world address or use water worlds to list the bodies of a visited star');
  const place = placeParts(here ?? '');
  if (!place.ok || !place.value.star) return refused('Give the full world address when the visit has no star address');
  const { galaxy, star } = place.value;
  return succeeded(placeKey({ galaxy, star, body: body.id }));
}
