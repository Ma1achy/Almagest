/** What of a star system is lit by a sun, as the film of the display asks for it (src/graph/film-curve.ts). */
import { cameraFocalPx, type CameraState } from '../../core/camera';
import { FILM, filmUse, type FilmUse, type LitBall } from '../../graph/film-curve';
import { PAIR_FLOATS, type BodyFrame } from './frame';
import type { BodyScene } from './scene';

/** The row of the strongest sun. By night a moon may lead the lights (frame.ts, moonOver): it is not one. */
const sunRow = (f: BodyFrame): number | undefined => f.sourceRow.find(r => f.order[r]!.albedo === undefined);
export function litBalls(f: BodyFrame, camera: Pick<CameraState, 'width' | 'height'> & CameraState): LitBall[] {
  const focal = cameraFocalPx(camera), n = f.order.length, half = camera.height / 2;
  const sun = sunRow(f);
  return f.order.flatMap((s, i) => {
    if (s.albedo === undefined) return [];
    const c = f.eyeKm[i]!, d = Math.hypot(...c), R = s.radiusM / 1e3, ahead = -c[2], inside = d < 1.02 * R;
    const a = Math.asin(Math.min(R / d, 1)), off = Math.acos(Math.min(Math.max(ahead / d, -1), 1));
    // From the eye's foot point: the eye is at -c from the middle.
    const o = sun !== undefined ? (i * n + sun) * PAIR_FLOATS : -1, up = o < 0 ? -90 : Math.asin(Math.min(Math.max([0, 1, 2].reduce((t, k) => t - c[k]! / d * f.pairs[o + k]!, 0) / Math.hypot(f.pairs[o]!, f.pairs[o + 1]!, f.pairs[o + 2]!), -1), 1)) * 180 / Math.PI;
    if (!inside && off - a > 1.4) return [];
    return [{ radiusPx: focal * Math.tan(Math.min(a, 1.5)), offPx: focal * Math.tan(Math.min(off, 1.5)), halfPx: half, inside, sunUp: up }];
  });
}
/** Angle about a sun that a film's meter leaves out, radians: the aureole of dusty air is brighter than any ground out to some twenty degrees. */
export const GLARE = 20 * Math.PI / 180;
/** Place of the strongest sun in the picture, the radius about it that is not metered, pixels, and how much that counts. */
export function sunGlare(f: BodyFrame, camera: CameraState, share: number): [number, number, number, number] {
  const row = sunRow(f); if (row === undefined || share <= 0) return [0, 0, 0, 0];
  const c = f.eyeKm[row]!, d = Math.hypot(...c), ahead = -c[2] / d; if (ahead < .15) return [0, 0, 0, 0];
  const focal = cameraFocalPx(camera); return [camera.width / 2 + focal * c[0] / -c[2], camera.height / 2 + focal * c[1] / -c[2], focal * Math.tan(GLARE) / ahead, share];
}
/** The line of the level horizon in the picture, as (x, y, z) with x px + y py + z above 0 over it, in pixels from the line, for one who stands or flies low over a world; and how much that counts. */
export function skySide(f: BodyFrame, camera: CameraState, share: number): [number, number, number, number] {
  const i = f.order.findIndex((s, k) => s.albedo !== undefined && Math.hypot(...f.eyeKm[k]!) < 1.02 * s.radiusM / 1e3); if (i < 0 || share <= 0) return [0, 0, 0, 0];
  const c = f.eyeKm[i]!, d = Math.hypot(...c), up = c.map(x => -x / d), R = f.order[i]!.radiusM / 1e3, dip = Math.sqrt(Math.max(1 - (R / d) ** 2, 0)), focal = cameraFocalPx(camera), n = Math.hypot(up[0]!, up[1]!); if (n < .2) return [0, 0, 0, 0];
  return [up[0]! / n, up[1]! / n, (focal * (dip - up[2]!) - up[0]! * camera.width / 2 - up[1]! * camera.height / 2) / n, share];
}

/** What the settings ask for: exposure for the lit subject (`litExposure`), the film curve (`litFilm`). */
export interface LitWish { litExposure?: boolean; litFilm?: boolean; exposeForGalaxy?: boolean; lookChosen?: boolean }
/** For the display (gpu/look.ts) and for the meter's uniform: twelve numbers, `sun`, `sky_side` and `lit` of meter-bins.wgsl. */
export interface LitUse { film: FilmUse & { metered: boolean }; meter: readonly number[]; /** How much of the picture has this without having been asked: all of it on the ground. The film of worlds beside it gives way by as much. */ land: number }
export const UNLIT: LitUse = { film: { share: 0, zone: 0, metered: false }, meter: Array<number>(12).fill(0), land: 0 };
/** On land they are the usual look (the owner's word, 25 December 2026): whole up to LOW km over a world with ground, gone at HIGH. */
const LOW = 3, HIGH = 30;
export function onLand(f: BodyFrame): number {
  const h = Math.min(...f.order.flatMap((s, i) => s.land ? [Math.hypot(...f.eyeKm[i]!) - s.radiusM / 1e3] : [])), t = Math.min(1, Math.max(0, (Math.log(HIGH) - Math.log(Math.max(h, 1e-6))) / Math.log(HIGH / LOW)));
  return Number.isFinite(h) ? t * t * (3 - 2 * t) : 0;
}
/**
 * All that the meter and the display do for things a sun lights, in one place: nothing without a system, with the exposure held for the galaxy, or
 * where the scene fixes its own exposure (`exposed` or `greyAt` on the body scene). That one test is the first line; nobody else asks.
 *
 * Not set, both are on over land and nowhere else, but for scenes that have the film of their own old picture (`film`) or are made for another look, and where the visitor chose a look. Set to true they are on for every lit world, set to false nowhere.
 *
 * The two settings are one thing when both are on, as they were made: film, exposed for the lit subject. With one of them alone
 *   exposure  the look's own curve stays, and its white is laid where the film has its own: `latitude` stops over middle grey, on which the lit subject prints
 *   film      the film is exposed by the look's own white, which is then the film's
 */
export function litUse(scene: BodyScene | null, f: BodyFrame | null, camera: CameraState, wish: LitWish): LitUse {
  if (!scene || !f || wish.exposeForGalaxy || scene.exposed !== undefined || scene.greyAt !== undefined) return UNLIT;
  const land = scene.film || scene.seenIn && scene.seenIn !== 'world' || wish.lookChosen ? 0 : onLand(f), usual = (x?: boolean) => x ?? land > 0, exposure = usual(wish.litExposure), film_ = usual(wish.litFilm), asked = !!(wish.litExposure || wish.litFilm);
  if (!exposure && !film_) return UNLIT;
  const { share: seen, zone } = filmUse(litBalls(f, camera)), share = asked ? seen : seen * land; if (share <= 0) return UNLIT;
  const film = { share: film_ ? share : 0, zone, metered: exposure };
  return { film, land: asked ? 0 : land, meter: exposure ? [...sunGlare(f, camera, share), ...skySide(f, camera, share), share, film_ ? 0 : 2 ** (FILM.latitude - zone), 0, 0] : UNLIT.meter };
}
