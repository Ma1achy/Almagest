/** The heat of whole spheres by place: where their suns stand through a day, and what each place sends out in the bands. The Planck law and one spectrum a substance (Kirchhoff); kinds/planet/land/heat.ts keeps the heat. */
import { steps, type Moment } from '../../universe/clock';
import { convertVector } from '../../core/frames';
import type { Bands } from './frame';
import { COLUMNS, REGOLITH, ROWS, STEFAN, groundHeatSteps, type Heater, type Soil } from '../../kinds/planet/land/heat';
import { briskHeat } from './brisk';
import { Kept } from './kept';
import { cross, dot, unit } from '../../makers/land/noise';
import type { V3 } from '../../core/sunlight';
import { radiance } from '../../core/planck';
import { sentAt, systemFrames, type BodyScene, type Sphere } from './scene';

/** Axes on the system's: the pole, the first sun's meridian on the equator, and the way from it to growing longitudes. `spin`: kinds/planet/land/heat.ts. */
export interface Day { pole: V3; noon: V3; side: V3; suns: Heater[]; spin: number }
const round = (x: number) => Math.round(x * 200) / 200;

export function dayOf(scene: BodyScene, s: Sphere, suns: readonly Sphere[]): Day {
  const to = suns.map(x => x.position.map((v, i) => v - s.position[i]!) as V3), pole = unit([...(s.spin?.pole ?? [0, 0, 1])] as V3), first = unit(to[0] ?? [1, 0, 0]);
  const up = dot(first, pole), noon = unit([first[0] - up * pole[0], first[1] - up * pole[1], first[2] - up * pole[2]]), side = cross(pole, noon);
  // Which way the ground turns: where the place that has noon has gone a thousandth of a day later.
  let spin = 2 * Math.PI / 1e9;
  if (s.spin?.way) spin = s.spin.way * 2 * Math.PI / s.spin.periodS;
  else if (s.spin) {
    const ground = (time: Moment) => systemFrames({ ...scene, time }).solid.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground;
    const moved = convertVector(convertVector(noon, scene.frame, ground(scene.time)), ground(scene.time + steps(1e-3 * s.spin.periodS)), scene.frame) as V3;
    spin = Math.sign(dot(moved, side)) * 2 * Math.PI / s.spin.periodS;
  }
  return { pole, noon, side, spin, suns: suns.map((x, k) => {
    const l = Math.hypot(...to[k]!), v = unit(to[k]!);
    return { sinLatitude: round(dot(v, pole)), longitude: round(Math.atan2(dot(v, side), dot(v, noon))), watts: scene.calm ? Math.exp(Math.round(Math.log(STEFAN * x.temperatureK ** 4 * (x.radiusM / l) ** 2) / scene.calm) * scene.calm) : Math.round(STEFAN * x.temperatureK ** 4 * (x.radiusM / l) ** 2) };
  }) };
}

/** How long a shadow on the ground is taken to have lain, s: a 24th of a day. */
export const shadeS = (s: Sphere) => Math.min(s.spin?.periodS ?? 1e9, 1e9) / 24;

/** A soil and its share of a sphere, with what it sends back of the light that falls on it at a wavelength. */
export interface Part { share: number; sent: (um: number) => number }
/** Radiance in the bands of every row and column, a fourth value unused, from the temperatures of the soils in the parts' order. */
export function glowMap(heat: Float32Array, parts: readonly Part[], bands: Bands): Float32Array<ArrayBuffer> {
  const out = new Float32Array(ROWS * COLUMNS * 4), S = parts.length;
  for (let at = 0; at < ROWS * COLUMNS; at++) parts.forEach((p, k) => {
    if (p.share > 0) for (let c = 0; c < 3; c++) for (const [um, w] of bands.channels[c]!) out[4 * at + c]! += p.share * w * (1 - p.sent(um / (1 + bands.z))) * radiance(heat[at * S + k]!, um, bands.z);
  });
  return out;
}

/** A sphere without ground: one grey soil that sends back `albedo` in every band. */
export const greySoil = (s: Sphere, suns: readonly Sphere[]): Soil => ({ inertia: s.inertia ?? REGOLITH, takes: suns.map(() => 1 - s.albedo!), emits: () => 1 - s.albedo! });
const HEATS = new Kept<Float32Array>(32), heatKey = (s: Sphere, day: Day) => JSON.stringify([day.suns, day.spin, s.albedo, s.inertia]);
const heatOf = (s: Sphere, day: Day, suns: readonly Sphere[]) => () => groundHeatSteps(day.suns, day.spin, [greySoil(s, suns)]);
/** Ahead of its first picture, in slices. */
export const greySoon = (s: Sphere, day: Day, suns: readonly Sphere[]) => HEATS.soon(heatKey(s, day), heatOf(s, day, suns));
export function greyGlow(s: Sphere, day: Day, suns: readonly Sphere[], bands: Bands, brisk = false): Float32Array<ArrayBuffer> {
  return glowMap(brisk ? briskHeat(day.suns, day.spin, greySoil(s, suns)) : HEATS.get(heatKey(s, day), heatOf(s, day, suns)), [{ share: 1, sent: s.reflects ? um => sentAt(s.reflects!, um) : () => s.albedo! }], bands);
}
