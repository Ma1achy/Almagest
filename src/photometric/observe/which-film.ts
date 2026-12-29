/**
 * What a picture is developed on, decided in one place for the meter, the display and the page. The first that holds:
 *   picked  a film the visitor picked, with its own exposure
 *   print   the film of the old picture this scene is made from (body/scene.ts `film`), exposed as its own program did
 *   lit     the film curve for what a sun or a lamp lights, with its meter for sun and sky (body/develop.ts), where the settings ask for it
 *           or where one is low over land, for which it is the usual way: coming down it takes the place of the film of worlds by its share (`lit.land`)
 *   look    the look in use, and beside a look for galaxies the film of worlds with its meter
 */
import { DEFAULT_LOOK, filmOf, lookFor, onFilm, type Look } from '../../graph/looks';
import type { CameraState } from '../../core/camera';
import type { Bands, BodyFrame } from '../body/frame';
import type { BodyScene } from '../body/scene';
import { UNLIT, litUse, type LitUse } from '../body/develop';
import type { ObsState } from '../types';
import { besideLook, seenIn, type Here } from './scene-exposure';

export type Stands = 'picked' | 'print' | 'lit' | 'look';
const pickedFilm = (obs: ObsState): boolean => { const look = lookFor(obs); return onFilm(obs) || !!obs.lookChosen && !!look && !!filmOf(look); };
/** An old picture's film shows in the look that its scene is made for, and beside the usual look where that is the one of worlds. */
const printed = (scene: BodyScene | null, obs: ObsState): boolean => { if (!scene?.film) return false; const own = seenIn(scene); return own !== undefined && !!lookFor(obs) && !obs.lookChosen && (obs.look === own || own === 'world' && obs.look === DEFAULT_LOOK); };

export interface Developed { by: Stands; /** The film of a world beside the look in use (gpu/look.ts). */ beside: Look | undefined; /** What is asked for things that a sun lights, nothing unless `by` is 'lit'. */ lit: LitUse }
export function whichFilm(scene: BodyScene | null, f: BodyFrame | null, camera: CameraState, obs: ObsState, bands: Bands, here?: Here | null): Developed {
  const first: Stands | null = pickedFilm(obs) ? 'picked' : printed(scene, obs) ? 'print' : null, lit = first ? UNLIT : litUse(scene, f, camera, obs);
  return lit === UNLIT ? { by: first ?? 'look', beside: besideLook(scene, obs, bands, here), lit } : { by: 'lit', beside: lit.land ? besideLook(scene, obs, bands, here) : undefined, lit };
}
