import type { CandelaPerM2, NanomaggiesPerArcsec2 } from '../../../../core/units';
// source: planet-clouds develop.py
import { DEFAULT_LOOK, LUMA, filmOf, lookFor, lookMatrix, LOOKS, whiteAsked, type Look, type LookId, type White } from '../graph/looks';
import { OLD_FILMS, type OldFilm } from '../../../run/config/films';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { luminance } from '../../../../core/physics/light/colour/luminance';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { radiance } from '../../../../core/physics/light/planck';
import type { BodyScene } from '../../../simulate/worlds/scene';
import { linesSeen } from '../../../../core/physics/light/emission/seen-lines';
import { FLOW_SPECTRA } from '../../../../makers/cosmos/galaxy/physics/gas/flow/spectra';
import { parsecM } from '../../../../core/physics/constants';
import { nebulaVisibleW, pulsarWebFromCompact } from '../../../../universe/systems/stars/pulsar-nebula';
import { shines } from './share';

const SR_PER_ARCSEC2 = (Math.PI / 648000) ** 2;
function cardOf(scene: BodyScene, bands: Bands): [number, number, number] | null {
  const world = scene.spheres.find(s => s.albedo !== undefined), suns = scene.spheres.filter(s => s.albedo === undefined && s.temperatureK > 0);
  if (!world || !suns.length) return null;
  return [0, 1, 2].map(c => suns.reduce(
    (t, s) => t + bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(s.temperatureK, um, bands.z), 0) * (s.radiusM / Math.hypot(...s.position.map((x, i) => x - world.position[i]!))) ** 2,
    0
  )) as [number, number, number];
}
// source: OURS, the inner edge of a disc or the hot deck of a brown dwarf sends some thirty times the mean light of its surface, and the meter reads up to 1.8 times its card
const SHINE_ROOM = 32;
function shineOf(scene: BodyScene, bands: Bands): [number, number, number] | null {
  const hottest = Math.max(0, ...scene.spheres.filter(shines).map(({ temperatureK }) => temperatureK));
  if (!hottest) return null;
  return [0, 1, 2].map(c => SHINE_ROOM * bands.channels[c]!.reduce((sum, [um, weight]) => sum + weight * radiance(hottest, um, bands.z), 0)) as [number, number, number];
}
function thrownLight(scene: BodyScene, bands: Bands): [number, number, number] | null {
  const flow = scene.spheres.find(({ outflow }) => outflow)?.outflow;
  if (!flow) return null;
  // source: OURS, a flow is about four times as long as wide, and its fronts shine as many times brighter than its mean as the hottest gas of a star
  const wm2Sr = SHINE_ROOM * flow.lineLuminosityW / (4 * Math.PI) / ((flow.lengthUnit * flow.unitM) ** 2 / 4), each = FLOW_SPECTRA[flow.spectrum].map(lines => linesSeen(bands, lines, wm2Sr / 3));
  return [0, 1, 2].map(c => each.reduce((sum, light) => sum + light[c]!, 0)) as [number, number, number];
}
const nebulaIn = (scene: BodyScene) => { for (const { compact } of scene.spheres) { const web = compact && pulsarWebFromCompact(compact, undefined, scene.time); if (web) return web; } };
// source: cloud/compact-look-4 compact-look/nebula.py SB_NEB, the mean light of the whole nebula from outside, white sunlight for its three channels
function nebulaLight(scene: BodyScene, bands: Bands): [number, number, number] | null {
  const web = nebulaIn(scene);
  return web ? linesSeen(bands, [.61, .55, .465].map(um => [um, 1 / 3] as const), nebulaVisibleW(web) / (4 * Math.PI) / (Math.PI * (web.radiusPc * parsecM) ** 2)) : null;
}
const fireIn = (scene: BodyScene) => scene.spheres.find(({ hole }) => hole)?.hole?.disc.state;
const starWhite = (scene: BodyScene, bands: Bands) => { const card = cardOf(scene, bands); return card && card.every(x => x > 0) ? { card } : null; };
export const seenIn = (scene: BodyScene): LookId | undefined => scene.seenIn ?? (scene.spheres.some(s => s.albedo !== undefined) && !scene.spheres.some(s => s.hole) ? 'world' : undefined);
export function besideLook(scene: BodyScene | null, obs: ObsState, bands: Bands): Look | undefined {
  if (!scene || obs.lookChosen || obs.look !== DEFAULT_LOOK || !lookFor(obs) || !seenIn(scene)) return undefined;
  const film = scene.film && 'curve' in OLD_FILMS[scene.film] ? scene.film : undefined;
  return withWhite(sceneLook({ ...scene, seenIn: 'world', film }, LOOKS.world, 'world', bands)!, obs);
}
// source: CIE D65, the white of daylight, by which the originals show the colour of a star
const SHINING: Look = { ...LOOKS.world, white: 6504 };
// source: cloud/disc-volume-4 disc-volume/shots.py TONES, the film of the thick disc calls 13000 K white
const FIRE: Look = { ...SHINING, film: 'disc-volume' }, THICK_FIRE: Look = { ...SHINING, white: 13000, film: 'disc-volume-thick' };
// source: cloud/live-jets live-jets/picture.py WHITE, a black body of 5900 K is neutral
const THROWN: Look = { ...LOOKS.world, white: 5900, film: 'young-jet' };
// source: cloud/compact-look-4 compact-look/web.py `crab_far`, .6 stops over middle grey stands the mean light of the nebula
const PRINTED: Look = { ...LOOKS.world, white: 6504, film: 'nebula-print' }, NEBULA_STOPS = .6;
export function thrownLook(scene: BodyScene, obs: ObsState): Look | undefined {
  if (obs.lookChosen || obs.look !== DEFAULT_LOOK || !lookFor(obs)) return undefined;
  if (scene.spheres.some(({ outflow }) => outflow)) return withWhite(THROWN, obs);
  return nebulaIn(scene) ? withWhite(PRINTED, obs) : undefined;
}
const filmFor = (state: ReturnType<typeof fireIn>): Look => state ? state === 'thick' ? THICK_FIRE : FIRE : SHINING;
export function shiningLook(scene: BodyScene, obs: ObsState): Look | undefined {
  if (obs.lookChosen || obs.look !== DEFAULT_LOOK || !lookFor(obs) || !scene.spheres.some(shines)) return undefined;
  return withWhite(filmFor(fireIn(scene)), obs);
}
export const lookIn = (scene: BodyScene | null, obs: ObsState, bands: Bands): Look | undefined => {
  const own = sceneLook(scene, lookFor(obs), obs.look, bands);
  return own && obs.look === 'world' ? withWhite(own, obs) : own;
};
const withWhite = (look: Look, obs: ObsState): Look => { const k = whiteAsked(obs); return k ? { ...look, white: k } : look; };
const STARLIT: NanomaggiesPerArcsec2 = 16;
export function worldMeter(scene: BodyScene | null, look: Look | undefined, bands: Bands, gain = 1, shining?: 'star' | 'flow'): [number, number, number, number] {
  const film = look && filmOf(look); if (!look || !film || !film.curve && !film.meter) return [0, 0, 0, 0];
  const card = scene && (shining === 'flow' ? thrownLight(scene, bands) ?? nebulaLight(scene, bands) : shining ? shineOf(scene, bands) : cardOf(scene, bands)),
    m = lookMatrix(look.white),
    light = card && card.every(x => x > 0) ? m.reduce((t, row, i) => t + LUMA[i]! * row.reduce((a, v, c) => a + v * card[c]!, 0), 0) * SR_PER_ARCSEC2 : STARLIT;
  const even = look.even ? 2 : 0,
    fixed = scene && seenIn(scene) === 'world' ? scene.greyAt !== undefined ? scene.greyAt / .18 / cardLight(scene) : scene.exposed !== undefined ? 1 / (film.card * 2 ** scene.exposed) : null : null;
  if (fixed !== null) return [light, fixed, gain, 4 + even];
  const state = scene && shining === 'star' ? fireIn(scene) : undefined;
  if (!state && !scene?.film && scene?.share === undefined && film === OLD_FILMS['planet-surfaces']) return [light, 1, gain, 8 + even];
  if (shining === 'flow' && !film.meter) return [light, 1 / (.18 * 2 ** NEBULA_STOPS), gain, 4 + even];
  const { key, share, all }: NonNullable<OldFilm['meter']> = film.meter ?? OLD_FILMS['planet-surfaces'].meter;
  return [light, scene?.share ?? share, key * gain, even + Number(!all) + (shining === 'flow' ? 16 : 0)];
}
export function cardLight(scene: BodyScene): CandelaPerM2 {
  const world = scene.spheres.find(s => s.albedo !== undefined)!; let t = 0;
  for (const s of scene.spheres) if (s.albedo === undefined && s.temperatureK > 0)
    t += luminance(s.temperatureK)
    * (s.radiusM / Math.hypot(...s.position.map((x, i) => x - world.position[i]!))) ** 2;
  return t;
}
export function sceneLook(scene: BodyScene | null, look: Look | undefined, id: LookId | undefined, bands: Bands): Look | undefined {
  if (!look || !scene || id !== seenIn(scene) || !(id === 'world' || scene.white !== undefined || scene.film || scene.drew)) return look;
  const asked = scene.white ?? (id === 'world' ? 'star' : look.white), white: White = asked === 'star' ? starWhite(scene, bands) ?? look.white : asked;
  return { ...look, white, ...(scene.film ? { film: OLD_FILMS[scene.film] } : {}), ...(scene.drew ? { even: true as const } : {}) };
}
