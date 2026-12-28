import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { BodyFrame } from '../../simulate/worlds/frame';
import type { CameraState } from '../camera/flight/state';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { TableRoom } from './layers';
import type { BodyScene } from '../../simulate/worlds/scene';
import type { SkyReader } from '../light/lens/sky/reader';
import type { SkyStars } from '../light/lens/view-rows';
import type { StarBend } from '../../simulate/light/lens/star-bend';

export const PLACES = {
  way: 'before the first ball: p, len, d, pixel and ahead, the ray of this pixel, may be changed (an eye that moves)',
  begin: 'd, p, len, pixel; d, light, through, dist may be changed',
  ball: 'as begin, and b, i, id; may continue',
  surface: 'as ball, and id, cos_t, sin_t, r_px, narrow, inside; may continue',
  over: 'as surface, and airy, eye',
  leaving: 'in leaving(b, normal, mu): may return the radiance',
  end: 'as begin',
  light_at: 'in light_at(p, src): l, the light so far, may be changed',
  beam: 'in land_light(hit, body, d), for source k: beam may be dimmed',
  ground_more: 'in land_light(hit, body, d), after the suns: lit, the light on a dull face with normal n_view, may be added to',
  ball_sun: 'in leaving(b, normal, mu), for source k: l, its light on a ball without ground, may be dimmed',
  ball_more: 'in leaving, after the suns: sum, the light on the face, may be added to',
  haze: 'in air_on(b, eye, d, start, end), before the first step: o.light may be added to; t1 is where the ray ends, inside: the eye is in the air',
  haze_sun: 'in air_on, for a step at p, dt long, and source k: l, its light there, may be dimmed',
  mist_suns: 'in mist_walk, before the first step: beams, the light of the suns in the body',
  mist_sun: 'in mist_walk, for a step at eye + d * t, m from the eye: beams may be dimmed',
  lamp_on: 'in lamps_on(p, n), for lamp i: lit, its light on the face, may be dimmed',
  lamp_air: 'in lamps_air, for lamp i at from_ + d * t, m from the eye: lit, the share it sends there, may be dimmed',
  lamp_mist: 'in mist_walk, for lamp j at the place at, m from the eye: lit, its light there, may be dimmed',
  lie: 'at the end of land_lie(off, level): o, what lies there, may be changed',
  about_sent: 'at the end of land_colour(off, level): o, the share the land sends back; second, how much of it is the second soil',
  sun_next: 'in land_light, for source k, before its own light is added to lit or made',
  sun_done: 'the same, after it',
  ground_seen: 'where ground of the trace\'s own is seen: light has it, by through and hit.cover',
  sun_part: 'at the end of a ray: part, the share of light that is the first sun\'s straight on what is seen, may be said',
  about_sun: 'in about_lit(body, k, off, h, sun, wide), whether sun k reaches land about the place that is lit: may return the share',
} as const;
export const INNER = {
  life_ground: 'in life, before the light on ground is asked: hit, d',
  life_round: 'in life, before the light on other ground is asked: round it, for what that sends on, or mirrored in its water',
  life_sea: 'in life, before the light on its sea is asked: d, far',
  life_lit: 'in life_land, after its light: f, n_view, rough',
  life_sent: 'in life_land, when sent, what the ground sends back, is known',
  life_drowned: 'in life_land, where a share of it is water',
  life_seen: 'in life, where part i is seen past w and haze',
  life_old_seen: 'the same under the old weather, past w and left',
  life_sun: 'in falls, for source k: o.beams[k], its direct light on a face with normal n, may be dimmed',
  lamp_sea: 'in deep_lamps_on(p, n), as lamp_on',
  lamp_sea_air: 'in deep_lamps_way, for lamp i at d * t, m from the eye, as lamp_air',
  life_haze: 'in life_air, for a step from last to t, km, and source k: lit, the share of its light there, may be dimmed',
} as const;
export type Place = keyof typeof PLACES | keyof typeof INNER;
export interface TracePart {
  id: string;

  module: string;

  shares?: readonly string[];

  tables?: number;

  last?: true;

  at: Partial<Record<Place, string>>;
}
export interface AirNow { tables: Float32Array; key: string; ground: Vector3 }
export interface PartLayer {
  readonly part: TracePart;
  wanted(scene: BodyScene): boolean;

  write(f: BodyFrame, bands: Bands, scene: BodyScene, from: { camera: CameraState; frames: FlightFrames; seconds?: number }, air: AirNow, room?: TableRoom): boolean | void;
  entries(): GPUBindGroupEntry[];

  encode?(enc: GPUCommandEncoder, between?: () => void): void;

  groups?(pipe: GPUComputePipeline): GPUBindGroup[];

  readonly cutInto?: number;

  readonly waits?: boolean;
  readonly holding?: boolean;
  readonly count?: number;
  readonly drawnIds?: readonly string[];
  readonly omitted?: number;

  readonly starBend?: StarBend | null;

  sky?: SkyReader | null;

  stars?: SkyStars | null;

  readonly brief?: true;
  destroy(): void;
}
