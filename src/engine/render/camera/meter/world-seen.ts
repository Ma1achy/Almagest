import { each } from '../../../../core/math/geometry/components';
import { dot, len, unit, type Vector3 } from '../../../../core/math/vec';
import { convert } from '../../../../core/physics/frames/coordinates';
import type { CandelaPerM2 } from '../../../../core/units';
import type { FlightFrames } from '../../../../core/physics/frames/flight';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { bandRedshift } from '../../../../makers/cosmos/galaxy/spectrum/observation-key';
import { channelBands } from '../../../../makers/cosmos/galaxy/spectrum/spectra';
import type { BodyScene } from '../../../simulate/worlds/scene';
import { cameraPlace, type CameraState } from '../flight/state';
import { CARD_OVER_UNIT, filmOf, isNeutral, type Look } from '../graph/look';
import { litShare, turnedShare } from './daylight';
import { besideLook, cardInSun, cardLight, lookIn, shiningLook, thrownLook, worldMeter } from './scene-exposure';
import { groundShare, worldShare } from './share';
import { bodiesFromEye, viewOf, worldFills } from './world-fills';

export interface WorldSeen {
  readonly own?: Look;
  readonly beside?: Look;
  readonly meter: readonly [light: number, share: number, key: number, how: number];
  readonly share: number;
  readonly ground: number;
  readonly mean: number;
  readonly sunUp: number;
  readonly daylight?: Daylight;
  readonly nearest?: string;
  readonly system: boolean;
}

export type Daylight = readonly [card: number, film: number, white: number, gain: number, turned: number];
// source: films.ts planet-surfaces and auto-exposure-hist.wgsl KEEPS_DETAIL, 1.7 times the unit of light through a gain of .72 stands at .93 of white
// source: OURS, a grey card of 18 % in the sun is shown at 33 % of white; shown at 18 % by its definition it was tried on 16 scenes on 1 January 2027 and left, lava, the Moon and a launch's sky came out too dark
const CARD_ON_FILM = CARD_OVER_UNIT * .72, CARD_ON_NEUTRAL = 1;

function daylightOn(scene: BodyScene, look: Look, bands: Parameters<typeof cardInSun>[2], gain: number, camera: CameraState, frames: FlightFrames, ground: number): Daylight | undefined {
  const { body, upCos, farRadii } = nearestLit(scene, camera, frames), curve = filmOf(look)?.curve;
  if (!body || scene.exposed !== undefined || scene.greyAt !== undefined || filmOf(look) && !curve) return undefined;
  const full = cardInSun(scene, look, bands), over = { body, sunUp: upCos, farRadii, ground }, card = full * litShare(over), open = 2 ** (scene.sunlitStops ?? look.sunlitStops);
  return card > 0 ? [card, curve ? card * curve.gain / (isNeutral(filmOf(look)) ? CARD_ON_NEUTRAL : CARD_ON_FILM) / open : 0, curve ? 0 : card / open, gain, full * turnedShare(over)] : undefined;
}

function nearestLit(scene: BodyScene, camera: CameraState, frames: FlightFrames) {
  const eye = convert(cameraPlace(camera, frames), scene.frame).offset, from = (a: Vector3, b: Vector3): Vector3 => each(i => b[i]! - a[i]!);
  const [world] = scene.spheres.filter(({ albedo }) => albedo !== undefined).sort((a, b) => len(from(a.position, eye)) - a.radiusM - len(from(b.position, eye)) + b.radiusM);
  const sun = scene.spheres.find(({ albedo, temperatureK }) => albedo === undefined && temperatureK > 0);
  if (!world || !sun) return { nearest: undefined, mean: 0, upCos: 0, farRadii: 1, body: undefined };
  const up = from(world.position, eye);
  return { nearest: world.id as string | undefined, mean: world.albedo!, upCos: dot(unit(up), unit(from(world.position, sun.position))), farRadii: len(up) / world.radiusM, body: world };
}

export interface WorldAwaited { readonly id: string; readonly groundCdM2: CandelaPerM2 }
export function worldAwaited(scene: BodyScene, camera: CameraState, frames: FlightFrames): WorldAwaited | undefined {
  const { nearest, mean, upCos } = nearestLit(scene, camera, frames), sunUp = Math.max(0, upCos);
  return nearest && worldFills(scene, camera, frames) ? { id: nearest, groundCdM2: cardLight(scene) * mean * sunUp } : undefined;
}

export function worldSeen(scene: BodyScene | null, obs: ObsState, camera: CameraState, frames: FlightFrames, chosen: Look | undefined): WorldSeen {
  const bands = { channels: channelBands(obs), z: bandRedshift(obs) }, own = lookIn(scene, obs, bands, chosen), { half, high } = viewOf(camera);
  const lit = besideLook(scene, obs, bands), shining = scene ? shiningLook(scene, obs) : undefined, thrown = scene ? thrownLook(scene, obs) : undefined;
  const plain = isNeutral(own && filmOf(own)), bodies = scene && (plain || (lit ?? shining ?? thrown)) ? bodiesFromEye(scene, camera, frames) : [], worlds = lit || plain ? bodies.filter(body => body.lit) : [];
  const ofWorlds = worldShare(worlds, half, high), ofStars = shining ? worldShare(bodies.filter(body => !body.lit && !body.flows), half, high) : 0;
  const ofFlows = thrown ? worldShare(bodies.filter(({ flows }) => flows), half, high) : 0, flows = ofFlows > Math.max(ofWorlds, ofStars);
  const shines = ofStars > ofWorlds, share = Math.max(ofStars, ofWorlds, ofFlows), beside = flows ? thrown : shines ? shining : lit;
  const ground = groundShare(worlds, half, high), filmed = beside ?? own, inView = scene && filmed && !flows && !shines && worldFills(scene, camera, frames);
  const near = worlds.length && scene ? nearestLit(scene, camera, frames) : undefined;
  return {
    own, beside, system: !!scene && !obs.exposeForGalaxy, meter: worldMeter(scene, beside ?? own, bands, obs.displayGainMult, flows ? 'flow' : shines ? 'star' : undefined),
    share, ground,
    ...inView && { daylight: daylightOn(scene, filmed, bands, obs.displayGainMult ?? 1, camera, frames, groundShare(bodiesFromEye(scene, camera, frames).filter(({ lit }) => lit), half, high)) },
    mean: near?.mean ?? 0, sunUp: Math.max(0, near?.upCos ?? 0), ...near?.nearest !== undefined && { nearest: near.nearest },
  };
}
