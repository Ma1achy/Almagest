/**
 * The exposure of an old picture in the look its scene opens in. The old program (planet-clouds develop.py) had a fixed one: 28,000 cd/m2 is 1.30 before its film curve
 * 1 - exp(-x^1.38), times 2 to the picture's own EV. The look's curve (engine/light/sky/look.wgsl) has two values the meter sets for each picture, its white level and its stretch.
 * Here they are the ones that lay the look "eye" over that film curve: 1.8 of 255 apart from 1 % to 120 % of a white card (tests/unit/scene-exposure.test.ts). No picture has a factor of its own.
 */
import { DEFAULT_LOOK, LUMA, OLD_FILMS, filmOf, lookFor, lookMatrix, LOOKS, whiteAsked, type Look, type LookId, type OldFilm, type White } from '../graph/looks';
import type { ObsState } from '../../../makers/galaxy/types';
import { observer } from '../../../makers/galaxy/physics/cones';
import type { Bands } from '../../body/frame';
import { radiance } from '../../../core/planck';
import type { V3 } from '../../../core/sunlight';
import type { BodyScene } from '../../body/scene';

/** White level over the light of a white card in full sun at EV 0, and the stretch. */
export const FILM = { eye: { white: 0.5905, stretch: 0.6188 } } as const;
const SR_PER_ARCSEC2 = (Math.PI / 648000) ** 2;
/** A white matte card that faces the sun sends back the sun's own radiance, thinned by how small it stands in the sky: its light in the picture's channels. */
function cardOf(scene: BodyScene, bands: Bands): [number, number, number] | null {
  const world = scene.spheres.find(s => s.albedo !== undefined), suns = scene.spheres.filter(s => s.albedo === undefined && s.temperatureK > 0); if (!world || !suns.length) return null;
  return [0, 1, 2].map(c => suns.reduce((t, s) => t + bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(s.temperatureK, um, bands.z), 0) * (s.radiusM / Math.hypot(...s.position.map((x, i) => x - world.position[i]!))) ** 2, 0)) as [number, number, number];
}
const starWhite = (scene: BodyScene, bands: Bands) => { const card = cardOf(scene, bands); return card && card.every(x => x > 0) ? { card } : null; };
/** The look a scene is first seen in: the one its record names; `world` for any other with a world and no hole. */
export const seenIn = (scene: BodyScene): LookId | undefined => scene.seenIn ?? (scene.spheres.some(s => s.albedo !== undefined) && !scene.spheres.some(s => s.hole) ? 'world' : undefined);
/** The developing of a world where nobody has chosen a look: it goes over from the one for galaxies, and back, with the light the meter reads. Undefined: the look in use alone. */
export function besideLook(scene: BodyScene | null, obs: ObsState, bands: Bands): Look | undefined {
  if (!scene || obs.lookChosen || obs.look !== DEFAULT_LOOK || !lookFor(obs) || seenIn(scene) !== 'world') return undefined;
  return withWhite(sceneLook(scene, LOOKS.world, 'world', bands)!, obs);
}
/** The look in use as this scene is seen in it. */
export const lookIn = (scene: BodyScene | null, obs: ObsState, bands: Bands): Look | undefined => { const own = sceneLook(scene, lookFor(obs), obs.look, bands); return own && obs.look === 'world' ? withWhite(own, obs) : own; };
/** A white the visitor has set goes before the sun's. */
const withWhite = (look: Look, obs: ObsState): Look => { const k = whiteAsked(obs); return k ? { ...look, white: k } : look; };
/** What a scene without a world is measured against where its visitor chose the look of worlds: a bright galaxy, nMgy an arcsec2. */
const STARLIT = 16;
/**
 * How far what is in the picture is a world: 1 from a sixth of the picture's height, 0 under a twenty-fifth, and 1 wherever the eye is low over its ground, whichever way it looks. By place and not by light, so that a night side counts too.
 * The picture goes over to it as fast as the exposure adapts. `eyeKm`: the world's middle on the camera's axes (right, down, back); `half`: from the middle of the picture to its corner; `high`: its height, both rad.
 */
export function worldShare(worlds: readonly { eyeKm: V3; radiusKm: number }[], half: number, high: number): number {
  const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return Math.max(0, ...worlds.map(({ eyeKm, radiusKm }) => {
    const far = Math.hypot(...eyeKm), limb = Math.asin(Math.min(1, radiusKm / far)), apart = Math.acos(Math.min(1, Math.max(-1, -eyeKm[2] / far)));
    return Math.max(ease(.3, .05, far / radiusKm - 1), ease(.04, .16, Math.min(2 * limb, limb + half - apart) / high));
  }));
}
/** What the meter needs for the film of a world (meter-bins.wgsl `world`): the light of a white card, nMgy an arcsec2, the share, the key and how: 1 only what has light, 2 brightness, 4 no share but a fixed light, which is `share` cards. */
export function worldMeter(scene: BodyScene | null, look: Look | undefined, bands: Bands, gain = 1): [number, number, number, number] {
  const film = look && filmOf(look); if (!look || !film?.curve) return [0, 0, 0, 0];
  const card = scene && cardOf(scene, bands), m = lookMatrix(look.white), light = card && card.every(x => x > 0) ? m.reduce((t, row, i) => t + LUMA[i]! * row.reduce((a, v, c) => a + v * card[c]!, 0), 0) * SR_PER_ARCSEC2 : STARLIT;
  const even = look.even ? 2 : 0, fixed = scene && seenIn(scene) === 'world' ? scene.greyAt !== undefined ? scene.greyAt / .18 / cardLight(scene) : scene.exposed !== undefined ? 1 / (film.card * 2 ** scene.exposed) : null : null;
  if (fixed !== null) return [light, fixed, gain, 4 + even];
  const { key, share, all }: NonNullable<OldFilm['meter']> = film.meter ?? OLD_FILMS['planet-surfaces'].meter;
  return [light, scene?.share ?? share, key * gain, even + Number(!all)];
}
/** What a white card sends back in full sun, cd m-2. */
export function cardLight(scene: BodyScene): number {
  const world = scene.spheres.find(s => s.albedo !== undefined)!; let t = 0;
  for (const s of scene.spheres) if (s.albedo === undefined && s.temperatureK > 0) for (let nm = 380; nm < 780; nm += 5) t += 683 * 5e-3 * observer(nm)[1] * 1.191043e8 / ((nm / 1e3) ** 5 * Math.expm1(14387.77 / (nm / 1e3 * s.temperatureK))) * (s.radiusM / Math.hypot(...s.position.map((x, i) => x - world.position[i]!))) ** 2;
  return t;
}
/** The look in use, with the white and the film of the old picture where the scene names one and is seen in the look it is for. */
export function sceneLook(scene: BodyScene | null, look: Look | undefined, id: LookId | undefined, bands: Bands): Look | undefined {
  if (!look || !scene || id !== seenIn(scene) || !(id === 'world' || scene.white !== undefined || scene.film || scene.drew)) return look;
  const asked = scene.white ?? (id === 'world' ? 'star' : look.white), white: White = asked === 'star' ? starWhite(scene, bands) ?? look.white : asked;
  return { ...look, white, ...(scene.film ? { film: OLD_FILMS[scene.film] } : {}), ...(scene.drew ? { even: true as const } : {}) };
}
/** The meter's white, in its surface brightness (nMgy an arcsec2), and the stretch; null where the scene names no exposure, or another look is in use than the one it is for. */
export function sceneLevels(scene: BodyScene | null, look: LookId | undefined, bands: Bands): { white: number; stretch: number } | null {
  const ev = scene?.exposed; if (!scene || ev === undefined || !look || look !== scene.seenIn || !(look in FILM)) return null;
  const card = cardOf(scene, bands); if (!card) return null;
  const luma = lookMatrix(sceneLook(scene, LOOKS[look], look, bands)!.white).reduce((t, row, i) => t + LUMA[i]! * row.reduce((a, m, c) => a + m * card[c]!, 0), 0), film = FILM[look as keyof typeof FILM];
  // With the old film the unit is that film's own; without, the look is laid over its curve.
  return { white: (scene.film ? 1 / OLD_FILMS[scene.film].card : film.white) * luma * SR_PER_ARCSEC2 / 2 ** ev, stretch: film.stretch };
}
