/**
 * The exposure of an old picture in the look its scene opens in. The old program (planet-clouds develop.py) had a fixed one: 28,000 cd/m2 is 1.30 before its film curve
 * 1 - exp(-x^1.38), times 2 to the picture's own EV. The look's curve (sky-and-lensing/look.wgsl) has two values the meter sets for each picture, its white level and its stretch.
 * Here they are the ones that lay the look "eye" over that film curve: 1.8 of 255 apart from 1 % to 120 % of a white card (tests/unit/scene-exposure.test.ts). No picture has a factor of its own.
 */
import { DEFAULT_LOOK, LUMA, OLD_FILMS, filmOf, lookFor, lookMatrix, LOOKS, whiteAsked, type HereMeter, type Look, type LookId, type OldFilm, type White } from '../../graph/looks';
import type { ObsState } from '../types';
import { observer } from '../physics/cones';
import type { Bands } from '../body/frame';
import { lightAt } from '../body/air';
import { radiance } from '../body/planck';
import type { V3 } from '../body/light';
import type { BodyScene } from '../body/scene';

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
export function besideLook(scene: BodyScene | null, obs: ObsState, bands: Bands, here?: Here | null): Look | undefined {
  if (!scene || obs.lookChosen || obs.look !== DEFAULT_LOOK || !lookFor(obs) || seenIn(scene) !== 'world') return undefined;
  return withWhite(sceneLook(scene, LOOKS.world, 'world', bands, here)!, obs);
}
/** The look in use as this scene is seen in it. */
export const lookIn = (scene: BodyScene | null, obs: ObsState, bands: Bands, here?: Here | null): Look | undefined => { const own = sceneLook(scene, lookFor(obs), obs.look, bands, here); return own && obs.look === 'world' ? withWhite(own, obs) : own; };
/** A white the visitor has set goes before the sun's. */
const withWhite = (look: Look, obs: ObsState): Look => { const k = whiteAsked(obs), film = filmOf(look); return k ? { ...look, white: k, ...(film?.tint ? { film: { ...film, tint: undefined } } : {}) } : look; };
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
/** The sun and the sky at the eye, in the picture's channels, as what a white card sends back there: of the suns, each with the sine of its height, and of the whole sky. */
export interface Here { suns: { light: V3; sine: number }[]; sky: V3 }
/** `suns`, `world`: their middles on the camera's axes, km; `air`: the tables of the world's air (body/air.ts), none without. */
export function hereLight(world: { eyeKm: V3; radiusKm: number }, suns: readonly { eyeKm: V3; radiusKm: number; temperatureK: number }[], air: Float32Array | null, bands: Bands): Here {
  const r = Math.hypot(...world.eyeKm), up = world.eyeKm.map(x => -x / r), sky: V3 = [0, 0, 0], h = Math.max(r - world.radiusKm, 0), tables = air && air.length > 4 ? air : null;
  return { sky, suns: suns.map(s => {
    const far = Math.hypot(...s.eyeKm), sine = s.eyeKm.reduce((t, x, i) => t + x * up[i]!, 0) / far, at = tables && lightAt(tables, world.radiusKm, h, sine);
    const light = [0, 1, 2].map(c => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(s.temperatureK, um, bands.z), 0) * (s.radiusKm / far) ** 2) as V3;
    light.forEach((x, c) => { sky[c]! += x * (at?.sky[c] ?? 0); });
    return { sine, light: light.map((x, c) => x * (at ? at.sun[c]! : sine > -Math.sqrt(1 - Math.min(1, world.radiusKm / r) ** 2) ? 1 : 0)) as V3 };
  }) };
}
const cardAt = (here: Here, floor: number, sun: number): V3 => [0, 1, 2].map(c => here.sky[c]! + here.suns.reduce((t, s) => t + s.light[c]! * Math.max(s.sine, floor) * sun, 0)) as V3;
/** Cone bands to the colours of a film: with its white, and the old program's own gains. */
export const filmMatrix = (look: Look): number[][] => { const tint = filmOf(look)?.tint, m = lookMatrix(look.white); return tint ? m.map((r, i) => r.map(x => x * tint[i]!)) : m; };
const through = (m: number[][], v: readonly number[]): V3 => m.map(r => r.reduce((t, x, i) => t + x * v[i]!, 0)) as V3, toGrey = (v: V3): V3 => { const y = Math.max(v.reduce((t, x, i) => t + x * LUMA[i]!, 0), 1e-30); return v.map(x => Math.max(x / y, .02)) as V3; };
/** The daylight white of cinematic-light/develop.py, taken out of a light it is told of. */
const PAPER = [1 / 1.0402, 1 / .9992, 1 / .8901] as const;
/** A film as this scene was printed with it (body/scene.ts `printed`), under the light at the eye. */
function printedFilm(scene: BodyScene, look: Look, here: Here | null | undefined, bands: Bands): OldFilm {
  const film = filmOf(look)!, p = scene.printed, at = film.here, photo = film.print?.kind === 'photo', out: OldFilm = { ...film };
  if (p?.contrast && film.print) out.print = { ...film.print, numbers: [p.contrast, film.print.numbers[1], film.print.numbers[2], film.print.numbers[3]] };
  if (p?.sat !== undefined && film.print?.kind === 'giant') out.print = { ...film.print, numbers: [film.print.numbers[0], p.sat, 0, 0] };
  if (p?.night) out.night = p.night;
  if (p?.corners !== undefined) out.corners = p.corners;
  if (p?.glare !== undefined && film.lens) out.lens = { ...film.lens, glare: p.glare };
  if (at) out.here = { ...at, ...(p?.auto && at.by === 'card' ? { by: 'log' as const, grey: .135, stops: 0, y: .58, wide: .45, high: .38, top: .9, over: .35, share: .9 } : {}) } as HereMeter;
  if (film.meter && p?.stops) out.meter = { ...film.meter, key: film.meter.key * 2 ** p.stops };
  if (out.here) out.here = { ...out.here, stops: out.here.stops + (p?.stops ?? 0) - 1.7 * (p?.night ?? 0) };
  const share = p?.adapt ?? (photo ? .75 : p?.warm ?? 0); if (!share || !here) return out;
  // The colour of the light: at the place, or for `warm` that of the star itself.
  const card = p?.warm ? cardOf(scene, bands) : cardAt(here, at?.floor ?? 0, 1); if (!card || !card.some(x => x > 0)) return out;
  const g = p?.light ? toGrey(p.light.map((x, i) => x * PAPER[i]!) as V3) : toGrey(through(filmMatrix(look), card)); out.tint = (film.tint ?? [1, 1, 1]).map((x, i) => x / (p?.adapt ? g[i]! ** share : 1 + share * (g[i]! - 1))) as unknown as [number, number, number];
  return out;
}
/** All that the meter needs for the film of a world, in the order of meter-bins.wgsl from `world` on. */
export function filmMeter(scene: BodyScene | null, look: Look | undefined, bands: Bands, here: Here | null, gain = 1): Float32Array {
  const out = new Float32Array(20), film = look && filmOf(look); if (!look || !film || !(film.curve || film.print)) return out;
  const m = filmMatrix(look), own = scene && seenIn(scene) === 'world'; out.set([0, 1, 2].map(c => m.reduce((t, r, i) => t + LUMA[i]! * r[c]!, 0)), 8); out[11] = look.even ? 1.5 - (film.corners ?? 0) : 0;
  const at = film.here, card = at && here && cardAt(here, at.floor, at.sun), top = scene && cardOf(scene, bands), light = (c: V3) => through(m, c).reduce((t, x, i) => t + LUMA[i]! * x, 0) * SR_PER_ARCSEC2;
  if (!at || !scene || !top || scene.exposed !== undefined) { out.set(worldMeter(own ? scene : null, look, bands, gain)); return out; }
  // A card of 18 hundredths sends back what a white one does over 1.5, by the old rule. It never goes to nothing: a night has other light.
  const ref = Math.max(card ? light(card) / 1.5 : light(top) / 1.5, light(top) * 2 ** -22); out[0] = ref; out[3] = 0;
  const box = scene.printed?.box, less = at.stops + Math.log2(gain), share = at.by === 'card' ? 0 : at.by === 'log' ? at.share ?? 1 : 1;
  out.set([{ card: 1, log: 2, lit: box ? 4 : 3, whole: 5 }[at.by], share, -less - share * Math.log2(at.grey)], 5);
  if (at.by === 'log') { out.set([at.y, at.wide, at.high, 0], 12); out.set([at.top, at.over], 16); }
  if (at.by === 'lit' && box) out.set(box, 12);
  if (at.by === 'whole') out.set([.985, Math.log2(at.white / at.grey)], 16);
  return out;
}
/** What the meter needs for the film of a world (meter-bins.wgsl `world`): the light of a white card, nMgy an arcsec2, the share, the key and how: 1 only what has light, 4 no share but a fixed light, which is `share` cards. */
export function worldMeter(scene: BodyScene | null, look: Look | undefined, bands: Bands, gain = 1): [number, number, number, number] {
  const film = look && filmOf(look); if (!look || !film || !(film.curve || film.print)) return [0, 0, 0, 0];
  const card = scene && cardOf(scene, bands), m = filmMatrix(look), light = card && card.every(x => x > 0) ? m.reduce((t, row, i) => t + LUMA[i]! * row.reduce((a, v, c) => a + v * card[c]!, 0), 0) * SR_PER_ARCSEC2 : STARLIT;
  const fixed = scene && seenIn(scene) === 'world' ? scene.greyAt !== undefined ? scene.greyAt / .18 / cardLight(scene) : scene.exposed !== undefined ? 1 / (film.card * 2 ** scene.exposed) : null : null;
  if (fixed !== null) return [light, fixed, gain, 4];
  const { key, share, all }: NonNullable<OldFilm['meter']> = film.meter ?? OLD_FILMS['planet-surfaces'].meter;
  return [light, scene?.share ?? share, key * gain, Number(!all)];
}
/** What a white card sends back in full sun, cd m-2. */
export function cardLight(scene: BodyScene): number {
  const world = scene.spheres.find(s => s.albedo !== undefined)!; let t = 0;
  for (const s of scene.spheres) if (s.albedo === undefined && s.temperatureK > 0) for (let nm = 380; nm < 780; nm += 5) t += 683 * 5e-3 * observer(nm)[1] * 1.191043e8 / ((nm / 1e3) ** 5 * Math.expm1(14387.77 / (nm / 1e3 * s.temperatureK))) * (s.radiusM / Math.hypot(...s.position.map((x, i) => x - world.position[i]!))) ** 2;
  return t;
}
/** The look in use, with the white and the film of the old picture where the scene names one and is seen in the look it is for. */
export function sceneLook(scene: BodyScene | null, look: Look | undefined, id: LookId | undefined, bands: Bands, here?: Here | null): Look | undefined {
  if (!look || !scene || id !== seenIn(scene) || !(id === 'world' || scene.white !== undefined || scene.film || scene.drew)) return look;
  const film = scene.film && OLD_FILMS[scene.film] as OldFilm, asked = scene.white ?? (id === 'world' ? film && film.print && film.print.kind !== 'giant' ? 5772 : 'star' : look.white), white: White = asked === 'star' ? starWhite(scene, bands) ?? look.white : asked;
  const own: Look = { ...look, white, ...(film ? { film } : {}), ...(scene.drew ? { even: true as const } : {}) };
  return film?.print ? { ...own, film: printedFilm(scene, own, here, bands) } : own;
}
/** The meter's white, in its surface brightness (nMgy an arcsec2), and the stretch; null where the scene names no exposure, or another look is in use than the one it is for. */
export function sceneLevels(scene: BodyScene | null, look: LookId | undefined, bands: Bands): { white: number; stretch: number } | null {
  const ev = scene?.exposed; if (!scene || ev === undefined || !look || look !== scene.seenIn || !(look in FILM)) return null;
  const card = cardOf(scene, bands); if (!card) return null;
  const luma = lookMatrix(sceneLook(scene, LOOKS[look], look, bands)!.white).reduce((t, row, i) => t + LUMA[i]! * row.reduce((a, m, c) => a + m * card[c]!, 0), 0), film = FILM[look as keyof typeof FILM];
  // With the old film the unit is that film's own; without, the look is laid over its curve.
  return { white: (scene.film ? 1 / OLD_FILMS[scene.film].card : film.white) * luma * SR_PER_ARCSEC2 / 2 ** ev, stretch: film.stretch };
}
