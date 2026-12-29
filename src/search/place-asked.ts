import { globeSoon } from '../session/deep-field/globe';
import { failed, succeeded, type Result } from '../core/result';
import { landOf, lives } from '../session/star-systems/scene';
import { worldFor } from '../engine/run/fields/near';
import { groundHeight } from '../makers/land/planet-sites/land/ground/relief';
import { broadGroundM } from '../kinds/land/planet/living/ground/broad';
import { finerClimate, lapse, type Globe } from '../makers/land/planet-sites/living/globe';
import { groundCauses } from '../kinds/land/planet/living/ground/changes';
import { livingPlanet } from '../makers/land/planet-sites/living/of-body';
import type { Planet } from '../makers/land/planet-sites/living/record';
import { climateFromGlobe, climateOverDryGround, weatherWorldFromPlanet } from '../kinds/land/planet/living/air/weather-climate';
import { sampleClimateAt, type ClimateSample, type WorldClimate } from '../makers/land/climate';
import { buildWorldProfile, resourcesAt, type Resources } from '../makers/land/minerals';
import { explainWeatherAt } from '../makers/land/weather';
import type { Moment } from '../universe/time/clock';
import type { Body, StarSystem } from '../universe/systems/record';
import { climateOver } from './field/site';

export type AskFault = { readonly kind: 'usage'; readonly say: string };
interface BodyAsk { readonly args: readonly string[]; readonly flags: Readonly<Record<string, string>>; readonly system?: StarSystem }
interface PlaceAsked { readonly system: StarSystem; readonly body: Body; readonly planet: Planet; readonly dir: readonly [number, number, number]; readonly heightM: number; readonly globe?: Globe; readonly climate: WorldClimate }
export const say = (words: string): Result<never, AskFault> => failed({ kind: 'usage', say: words });

export function bodyAsked({ flags, system }: BodyAsk): Result<{ system: StarSystem; body: Body }, AskFault> {
  if (!system) return say('Visit a star first with go star');
  const solid = system.bodies.filter(b => b.kind !== 'star' && !livingPlanet(system, b).giant && b.air > 0), body = flags.kind ? system.bodies.find(b => b.id === flags.kind) : solid.find(b => b.make === 'sea') ?? solid[0];
  return body ? succeeded({ system, body }) : say(flags.kind ? `No body ${flags.kind} here` : 'No world with ground and air here');
}

export function dirAsked(args: readonly string[]): Result<readonly [number, number, number], AskFault> {
  const [lat, lon] = args.map(Number), rad = Math.PI / 180;
  if (args.length !== 2 || !(Math.abs(lat!) <= 90) || !Number.isFinite(lon!)) return say('Give latitude and longitude in degrees');
  return succeeded([Math.cos(lat! * rad) * Math.cos(lon! * rad), Math.cos(lat! * rad) * Math.sin(lon! * rad), Math.sin(lat! * rad)]);
}

async function placeAsked(ask: BodyAsk): Promise<Result<PlaceAsked, AskFault>> {
  const found = bodyAsked(ask), dir = dirAsked(ask.args);
  if (!found.ok) return found;
  if (!dir.ok) return dir;
  const { system, body } = found.value, planet = livingPlanet(system, body), at = dir.value;
  if (planet.giant || !(planet.pressure > 0)) return say(`${body.id} has no ground under air`);
  if (lives(system, body)) {
    const held = await globeSoon(planet, body.radius);
    if (!held.ok) return say('The crust of ' + body.id + ' did not load');
    const globe = held.value;
    return succeeded({ system, body, planet, dir: at, heightM: broadGroundM(planet, globe, [...at]), globe, climate: globe.seasonal });
  }
  const world = worldFor(landOf(system, body), body.radius);
  return succeeded({ system, body, planet, dir: at, heightM: groundHeight(world, 0)([...at]), climate: climateOver(world, planet) });
}

export async function climateAsked(ask: BodyAsk, date: Moment): Promise<Result<ClimateSample & { readonly body: string; readonly heightM: number }, AskFault>> {
  const place = await placeAsked(ask);
  if (!place.ok) return place;
  const { body, climate, dir, heightM, globe } = place.value;
  return succeeded({ body: body.id, heightM, ...sampleClimateAt(climate, dir, heightM, date, globe && finerClimate(globe, [...dir])) });
}

export async function weatherAsked(ask: BodyAsk, date: Moment) {
  const place = await placeAsked(ask);
  if (!place.ok) return place;
  const { body, planet, climate, dir, heightM, globe } = place.value, over = globe ? climateFromGlobe(planet, globe) : climateOverDryGround(climate, () => heightM);
  const told = explainWeatherAt({ ...weatherWorldFromPlanet(planet, body.radius, climate.record.sky), lapseKM: lapse(planet) }, over, [...dir], Number(ask.flags.height ?? 10), date);
  return told.ok ? succeeded({ body: body.id, ...told.value }) : say(`No weather there: ${told.error.kind}`);
}

export async function mineralsAsked(ask: BodyAsk, date: Moment): Promise<Result<Resources & { readonly body: string }, AskFault>> {
  const place = await placeAsked(ask), now = await climateAsked(ask, date);
  if (!place.ok) return place;
  if (!now.ok) return now;
  const { system, body, planet, globe, dir, heightM } = place.value, groundAt = globe && ((d: PlaceAsked['dir']) => groundCauses(planet, globe, d)), profile = buildWorldProfile({ system, body, moment: date, groundAt });
  if (!profile.ok) return say(`No minerals there: ${profile.error.kind}`);
  const found = resourcesAt(profile.value, { dir, ground: groundAt?.(dir), elevationM: heightM, temperatureK: now.value.annualMeanKelvin, rainMYr: now.value.annualRainMYr, runoffMYr: now.value.annualRunoffMYr });
  return found.ok ? succeeded({ body: body.id, ...found.value }) : say(`No minerals there: ${found.error.kind}`);
}
