import type { CandelaPerM2, NanomaggiesPerArcsec2 } from '../../../../core/units';
// source: planet-clouds develop.py
import { DEFAULT_LOOK, LUMA, filmOf, lookFor, lookMatrix, LOOKS, whiteAsked, type Look, type LookId, type White } from '../graph/looks';
import { OLD_FILMS, type OldFilm } from '../../../run/config/films';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { observer } from '../../../../core/physics/light/filters/cones';
import type { Bands } from '../../../../core/physics/light/bands';
import { radiance } from '../../../../core/physics/light/planck';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { BodyScene } from '../../../simulate/worlds/scene';

export const FILM = { eye: { white: 0.5905, stretch: 0.6188 } } as const;
const SR_PER_ARCSEC2 = (Math.PI / 648000) ** 2;
function cardOf(scene: BodyScene, bands: Bands): [number, number, number] | null {
  const world = scene.spheres.find(s => s.albedo !== undefined), suns = scene.spheres.filter(s => s.albedo === undefined && s.temperatureK > 0);
  if (!world || !suns.length) return null;
  return [0, 1, 2].map(c => suns.reduce(
    (t, s) => t + bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(s.temperatureK, um, bands.z), 0) * (s.radiusM / Math.hypot(...s.position.map((x, i) => x - world.position[i]!))) ** 2,
    0
  )) as [number, number, number];
}
const starWhite = (scene: BodyScene, bands: Bands) => { const card = cardOf(scene, bands); return card && card.every(x => x > 0) ? { card } : null; };
export const seenIn = (scene: BodyScene): LookId | undefined => scene.seenIn ?? (scene.spheres.some(s => s.albedo !== undefined) && !scene.spheres.some(s => s.hole) ? 'world' : undefined);
export function besideLook(scene: BodyScene | null, obs: ObsState, bands: Bands): Look | undefined {
  if (!scene || obs.lookChosen || obs.look !== DEFAULT_LOOK || !lookFor(obs) || seenIn(scene) !== 'world') return undefined;
  return withWhite(sceneLook(scene, LOOKS.world, 'world', bands)!, obs);
}
export const lookIn = (scene: BodyScene | null, obs: ObsState, bands: Bands): Look | undefined => {
  const own = sceneLook(scene, lookFor(obs), obs.look, bands);
  return own && obs.look === 'world' ? withWhite(own, obs) : own;
};
const withWhite = (look: Look, obs: ObsState): Look => { const k = whiteAsked(obs); return k ? { ...look, white: k } : look; };
const STARLIT: NanomaggiesPerArcsec2 = 16;
export function worldShare(worlds: readonly { eyeKm: Vector3; radiusKm: number }[], half: number, high: number): number {
  const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return Math.max(0, ...worlds.map(({ eyeKm, radiusKm }) => {
    const far = Math.hypot(...eyeKm), limb = Math.asin(Math.min(1, radiusKm / far)), apart = Math.acos(Math.min(1, Math.max(-1, -eyeKm[2] / far)));
    const inView = Math.min(2 * limb, limb + half - apart) / high;
    return Math.max(ease(.3, .05, far / radiusKm - 1) * ease(0, .04, inView), ease(.04, .16, inView));
  }));
}
export function worldMeter(scene: BodyScene | null, look: Look | undefined, bands: Bands, gain = 1): [number, number, number, number] {
  const film = look && filmOf(look); if (!look || !film?.curve) return [0, 0, 0, 0];
  const card = scene && cardOf(scene, bands),
    m = lookMatrix(look.white),
    light = card && card.every(x => x > 0) ? m.reduce((t, row, i) => t + LUMA[i]! * row.reduce((a, v, c) => a + v * card[c]!, 0), 0) * SR_PER_ARCSEC2 : STARLIT;
  const even = look.even ? 2 : 0,
    fixed = scene && seenIn(scene) === 'world' ? scene.greyAt !== undefined ? scene.greyAt / .18 / cardLight(scene) : scene.exposed !== undefined ? 1 / (film.card * 2 ** scene.exposed) : null : null;
  if (fixed !== null) return [light, fixed, gain, 4 + even];
  const { key, share, all }: NonNullable<OldFilm['meter']> = film.meter ?? OLD_FILMS['planet-surfaces'].meter;
  return [light, scene?.share ?? share, key * gain, even + Number(!all)];
}
export function cardLight(scene: BodyScene): CandelaPerM2 {
  const world = scene.spheres.find(s => s.albedo !== undefined)!; let t = 0;
  for (const s of scene.spheres) if (s.albedo === undefined && s.temperatureK > 0) for (let nm = 380; nm < 780; nm += 5)
    t += 683 * 5e-3 * observer(nm)[1] * 1.191043e8 / ((nm / 1e3) ** 5 * Math.expm1(14387.77 / (nm / 1e3 * s.temperatureK)))
    * (s.radiusM / Math.hypot(...s.position.map((x, i) => x - world.position[i]!))) ** 2;
  return t;
}
export function sceneLook(scene: BodyScene | null, look: Look | undefined, id: LookId | undefined, bands: Bands): Look | undefined {
  if (!look || !scene || id !== seenIn(scene) || !(id === 'world' || scene.white !== undefined || scene.film || scene.drew)) return look;
  const asked = scene.white ?? (id === 'world' ? 'star' : look.white), white: White = asked === 'star' ? starWhite(scene, bands) ?? look.white : asked;
  return { ...look, white, ...(scene.film ? { film: OLD_FILMS[scene.film] } : {}), ...(scene.drew ? { even: true as const } : {}) };
}
export function sceneLevels(scene: BodyScene | null, look: LookId | undefined, bands: Bands): { white: number; stretch: number } | null {
  const ev = scene?.exposed; if (!scene || ev === undefined || !look || look !== scene.seenIn || !(look in FILM)) return null;
  const card = cardOf(scene, bands); if (!card) return null;
  const luma = lookMatrix(sceneLook(scene, LOOKS[look], look, bands)!.white).reduce((t, row, i) => t + LUMA[i]! * row.reduce((a, m, c) => a + m * card[c]!, 0), 0),
    film = FILM[look as keyof typeof FILM];
  return { white: (scene.film ? 1 / OLD_FILMS[scene.film].card : film.white) * luma * SR_PER_ARCSEC2 / 2 ** ev, stretch: film.stretch };
}
