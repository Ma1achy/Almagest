import { clamp, type Vector3 } from '../../../../core/math/vec';
import { smoothstep01 } from '../../../../core/math/smooth';
import { succeeded } from '../../../../core/result';
import type { Waters } from '../../../../makers/land/waters/gives';
import type { Weather } from '../../../../makers/land/weather/gives';
import type { VerticalColumnArrays } from '../../../../makers/land/weather/sky/cloud-kinds';
import type { WeatherSample } from '../../../../makers/land/weather/sky/column';
import { weatherSurfaceM } from '../../../../makers/shared/particles/cover';
import type { Answer } from '../../../../universe/address/faces';

export const GLOBE_WIDE = 96;
export const LAND_FIELDS = 6;
const HIGH = GLOBE_WIDE / 2, PLACES = GLOBE_WIDE * HIGH;
// source: kinds/land/weather/rust/src/weather.rs (Model::made), layer edges as shares of the surface pressure; fields u, v, sigma speed, T, q, condensation
const EDGES = [0, 0.10, 0.20, 0.32, 0.45, 0.58, 0.71, 0.83, 0.93, 1];
const LAYERS = EDGES.slice(1).map((edge, i) => (edge + EDGES[i]!) / 2);
const FIELDS = 6, SURFACE_FIELDS = 7, SNAPSHOTS = 17;
const HOURS_A_DAY = 24;
// source: OURS, the depth over which a rising parcel gives up most of its vapour, one scale height of water in air
const VAPOUR_SCALE_M = 2500;
const DEEP_SEA_M = -3000;

export interface WeatherGlobe {
  readonly radiusM: number;
  readonly surfacePressurePa: number;
  readonly history: Float32Array<ArrayBuffer>;
  readonly land: Float32Array<ArrayBuffer>;
}

export function directionOn(row: number, column: number): Vector3 {
  const latitude = Math.PI * ((row + 0.5) / HIGH - 0.5), longitude = 2 * Math.PI * ((column + 0.5) / GLOBE_WIDE - 0.5);
  return [Math.cos(latitude) * Math.cos(longitude), Math.cos(latitude) * Math.sin(longitude), Math.sin(latitude)];
}

function atPressure(pressurePa: Float64Array, wantedPa: number) {
  let below = 0;
  while (below < pressurePa.length - 2 && pressurePa[below + 1]! > wantedPa) below++;
  const low = pressurePa[below]!, high = pressurePa[below + 1]!;
  const share = clamp(Math.log(low / wantedPa) / Math.log(low / high), 0, 1);
  return (values: Float64Array) => values[below]! + (values[below + 1]! - values[below]!) * share;
}

function layerOf(profile: VerticalColumnArrays, surfacePa: number, layer: number, gravityScaleM: number) {
  const pressurePa = layer * surfacePa, at = atPressure(profile.pressurePa, pressurePa);
  const temperatureK = at(profile.temperatureK), vapour = at(profile.mixingRatio), upMS = at(profile.verticalWindMS);
  const humidity = at(profile.relativeHumidity), saturated = vapour / Math.max(humidity, 1e-3);
  // source: hydrostatic balance, d sigma / dt = -w sigma / H; condensation of rising saturated air, w dq/dz
  return [at(profile.windEastMS), at(profile.windNorthMS), -upMS * layer / gravityScaleM, temperatureK, vapour,
    Math.max(upMS, 0) * saturated / VAPOUR_SCALE_M * smoothstep01(0.8, 1, humidity)];
}

// source: OURS, a sky full of storms rains 60 mm a day, as the strongest cells of the simulated tropics do (planet-clouds.md section 2)
const STORMY_MM_DAY = 60;
const convectiveMmDay = ({ sky: { storm } }: WeatherSample) => STORMY_MM_DAY * storm.intensity;

function toFaces(fields: Float32Array, field: number, along: number, up: number) {
  for (let layer = 0; layer < LAYERS.length; layer++) {
    const first = (field * LAYERS.length + layer) * PLACES, middles = fields.slice(first, first + PLACES);
    for (let j = 0; j < HIGH; j++) for (let i = 0; i < GLOBE_WIDE; i++) {
      const next = middles[Math.min(j + up, HIGH - 1) * GLOBE_WIDE + (i + along) % GLOBE_WIDE]!;
      fields[first + j * GLOBE_WIDE + i] = (middles[j * GLOBE_WIDE + i]! + next) / 2;
    }
  }
}

export function weatherGlobe(weather: Weather, waters: Waters): Answer<WeatherGlobe> {
  const surface = new Float32Array(1 + SURFACE_FIELDS * PLACES), fields = new Float32Array(FIELDS * LAYERS.length * PLACES);
  const land = new Float32Array(LAND_FIELDS * PLACES);
  let radiusM = 0, meanPa = 0;
  surface[0] = GLOBE_WIDE;
  for (let j = 0; j < HIGH; j++) for (let i = 0; i < GLOBE_WIDE; i++) {
    const direction = directionOn(j, i), place = j * GLOBE_WIDE + i;
    const spot = { direction, cellM: radiusM ? Math.PI * radiusM / HIGH : 2e5 };
    const air = weather.at({ ...spot, heightM: 0 }, 'sustained');
    if (!air.ok) return air;
    const bed = waters.at(spot);
    if (!bed.ok) return bed;
    const { profile, surfacePressurePa, surfaceTemperatureK } = air.value;
    radiusM = air.value.radiusM;
    meanPa += surfacePressurePa / PLACES;
    const wet = bed.value.surfacePresent ? 1 : 0;
    const under = [surfacePressurePa, convectiveMmDay(air.value), HOURS_A_DAY * air.value.sky.precipitation.groundRateMmH, 0, wet, 0, surfaceTemperatureK];
    under.forEach((value, field) => { surface[1 + field * PLACES + place] = value; });
    if (profile) {
      const scaleM = (profile.heightsM[1]! - profile.heightsM[0]!) / Math.log(profile.pressurePa[0]! / profile.pressurePa[1]!);
      LAYERS.forEach((layer, k) => layerOf(profile, surfacePressurePa, layer, scaleM)
        .forEach((value, field) => { fields[(field * LAYERS.length + k) * PLACES + place] = value; }));
    }
    const mapped = ((HIGH - 1 - j) * GLOBE_WIDE + i) * LAND_FIELDS;
    land[mapped] = wet ? DEEP_SEA_M : Math.max(weatherSurfaceM(bed.value), 1);
    land[mapped + 3] = wet;
  }
  toFaces(fields, 0, 1, 0);
  toFaces(fields, 1, 0, 1);
  const history = new Float32Array(surface.length + SNAPSHOTS * fields.length);
  history.set(surface);
  for (let snapshot = 0; snapshot < SNAPSHOTS; snapshot++) history.set(fields, surface.length + snapshot * fields.length);
  return succeeded({ radiusM, surfacePressurePa: meanPa, history, land });
}
