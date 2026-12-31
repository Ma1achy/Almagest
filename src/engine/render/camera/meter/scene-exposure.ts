import type { CandelaPerM2, NanomaggiesPerArcsec2 } from '../../../../core/units';
// source: planet-clouds develop.py
import { DEFAULT_LOOK, LUMA, filmOf, lookFor, lookMatrix, LOOKS, whiteAsked, type Look, type LookId, type White } from '../graph/looks';
import { OLD_FILMS, type OldFilm } from '../../../run/config/films';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { luminance } from '../../../../core/physics/light/colour/luminance';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { radiance } from '../../../../core/physics/light/planck';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { BodyScene } from '../../../simulate/worlds/scene';

const SR_PER_ARCSEC2 = (Math.PI / 648000) ** 2;
function cardOf(scene: BodyScene, bands: Bands): [number, number, number] | null {
  const world = scene.spheres.find(s => s.albedo !== undefined), suns = scene.spheres.filter(s => s.albedo === undefined && s.temperatureK > 0);
  if (!world || !suns.length) return null;
  return [0, 1, 2].map(c => suns.reduce(
    (t, s) => t + bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(s.temperatureK, um, bands.z), 0) * (s.radiusM / Math.hypot(...s.position.map((x, i) => x - world.position[i]!))) ** 2,
    0
  )) as [number, number, number];
}
export const shines = ({ albedo, temperatureK }: BodyScene['spheres'][number]) => albedo === undefined && temperatureK > 0;
// source: OURS, the inner edge of a disc or the hot deck of a brown dwarf sends some thirty times the mean light of its surface, and the meter reads up to 1.8 times its card
const SHINE_ROOM = 32;
function shineOf(scene: BodyScene, bands: Bands): [number, number, number] | null {
  const hottest = Math.max(0, ...scene.spheres.filter(shines).map(({ temperatureK }) => temperatureK));
  if (!hottest) return null;
  return [0, 1, 2].map(c => SHINE_ROOM * bands.channels[c]!.reduce((sum, [um, weight]) => sum + weight * radiance(hottest, um, bands.z), 0)) as [number, number, number];
}
// source: OURS, fitted to the originals: the face of the Sun is developed brighter than a deck of 1200 K, as in stars-close approach-3 beside stars-look-3 brown
const SHINE_KEY = { from: 1e3 as CandelaPerM2, power: 1 / 40 };
const shineKey = (scene: BodyScene) => Math.max(1, luminance(Math.max(...scene.spheres.filter(shines).map(({ temperatureK }) => temperatureK))) / SHINE_KEY.from) ** SHINE_KEY.power;
// source: cloud/disc-volume-4 disc-volume/shots.py TONES and develop.py `high`: the brightest hundredth of the light stands so many times over white, and blazing parts burn out, as in a photograph of a fire; their curve gives white as much as this film gives 1.5 of its key
const FIRE = { share: .99, over: { thin: 8, opaque: 8, thick: 2.3 }, key: 1.5 } as const;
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
export function shiningLook(scene: BodyScene, obs: ObsState): Look | undefined {
  if (obs.lookChosen || obs.look !== DEFAULT_LOOK || !lookFor(obs) || !scene.spheres.some(shines)) return undefined;
  return withWhite(SHINING, obs);
}
export const lookIn = (scene: BodyScene | null, obs: ObsState, bands: Bands): Look | undefined => {
  const own = sceneLook(scene, lookFor(obs), obs.look, bands);
  return own && obs.look === 'world' ? withWhite(own, obs) : own;
};
const withWhite = (look: Look, obs: ObsState): Look => { const k = whiteAsked(obs); return k ? { ...look, white: k } : look; };
const STARLIT: NanomaggiesPerArcsec2 = 16;
export interface WorldInView { readonly eyeKm: Vector3; readonly radiusKm: number }
const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function filled({ eyeKm, radiusKm }: WorldInView, half: number, high: number): { inView: number; low: number } {
  const far = Math.hypot(...eyeKm), limb = Math.asin(Math.min(1, radiusKm / far)), apart = Math.acos(Math.min(1, Math.max(-1, -eyeKm[2] / far)));
  const inView = Math.min(2 * limb, limb + half - apart) / high;
  return { inView, low: ease(.3, .05, far / radiusKm - 1) * ease(0, .04, inView) };
}
export const worldShare = (worlds: readonly WorldInView[], half: number, high: number): number => Math.max(0, ...worlds.map(world => {
  const { inView, low } = filled(world, half, high);
  return Math.max(low, ease(.04, .16, inView));
}));
export const groundShare = (worlds: readonly WorldInView[], half: number, high: number): number => Math.max(0, ...worlds.map(world => filled(world, half, high).low));
export function worldMeter(scene: BodyScene | null, look: Look | undefined, bands: Bands, gain = 1, shining = false): [number, number, number, number] {
  const film = look && filmOf(look); if (!look || !film?.curve) return [0, 0, 0, 0];
  const card = scene && (shining ? shineOf(scene, bands) : cardOf(scene, bands)),
    m = lookMatrix(look.white),
    light = card && card.every(x => x > 0) ? m.reduce((t, row, i) => t + LUMA[i]! * row.reduce((a, v, c) => a + v * card[c]!, 0), 0) * SR_PER_ARCSEC2 : STARLIT;
  const even = look.even ? 2 : 0,
    fixed = scene && seenIn(scene) === 'world' ? scene.greyAt !== undefined ? scene.greyAt / .18 / cardLight(scene) : scene.exposed !== undefined ? 1 / (film.card * 2 ** scene.exposed) : null : null;
  if (fixed !== null) return [light, fixed, gain, 4 + even];
  const { key, share, all }: NonNullable<OldFilm['meter']> = film.meter ?? OLD_FILMS['planet-surfaces'].meter;
  const state = scene && shining ? fireIn(scene) : undefined;
  if (state) return [light, FIRE.share, FIRE.key * FIRE.over[state === 'opaque' || state === 'thick' ? state : 'thin'] * gain, even + Number(!all)];
  return [light, scene?.share ?? share, key * gain * (scene && shining ? shineKey(scene) : 1), even + Number(!all)];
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
