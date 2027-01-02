import { clamp, type Vector3 } from '../../../../core/math/vec';
import { smoothstep01 } from '../../../../core/math/smooth';
import { succeeded } from '../../../../core/result';
import type { SkyAirStrip } from '../../../../engine/render/volume/clouds/gives';
import type { Waters } from '../../../../makers/land/waters/gives';
import type { Weather } from '../../../../makers/land/weather/gives';
import type { VerticalColumnArrays } from '../../../../makers/land/weather/sky/cloud-kinds';
import type { WeatherSample } from '../../../../makers/land/weather/sky/column';
import { weatherSurfaceM } from '../../../../makers/shared/particles/cover';
import type { Answer } from '../../../../universe/address/faces';

export const GLOBE_WIDE = 96;
// source: Earth from space in Node on an M3 (2 January 2027), skies laid from 24, 48 and 96 columns round on the same page: the three upper layers take .65, .75 and .67 per km in the mean at 24, .21, .33 and .44 at 48 and .27, .30 and .40 at 96, and the second of them covers 62, 44 and 40 % of it; the air of 24 took 86 ms, of 48 331 ms, of 96 1.3 s in a hand that knew the world
export const SKETCH_WIDE = GLOBE_WIDE / 2;
export const LAND_FIELDS = 6;
// source: kinds/land/weather/rust/src/weather.rs (Model::made), layer edges as shares of the surface pressure; fields u, v, sigma speed, T, q, condensation
const EDGES = [0, 0.10, 0.20, 0.32, 0.45, 0.58, 0.71, 0.83, 0.93, 1];
const LAYERS = EDGES.slice(1).map((edge, i) => (edge + EDGES[i]!) / 2);
const FIELDS = 6, SURFACE_FIELDS = 7, SNAPSHOTS = 17;
const HOURS_A_DAY = 24;
// source: OURS, the depth over which a rising parcel gives up most of its vapour, one scale height of water in air
const VAPOUR_SCALE_M = 2500;
const DEEP_SEA_M = -3000;

export interface WeatherGlobe {
  readonly steady?: true;
  readonly radiusM: number;
  readonly surfacePressurePa: number;
  readonly history: Float32Array<ArrayBuffer>;
  readonly land: Float32Array<ArrayBuffer>;
}

export function directionOn(row: number, column: number, wide = GLOBE_WIDE): Vector3 {
  const latitude = Math.PI * ((row + 0.5) / (wide / 2) - 0.5), longitude = 2 * Math.PI * ((column + 0.5) / wide - 0.5);
  return [Math.cos(latitude) * Math.cos(longitude), Math.cos(latitude) * Math.sin(longitude), Math.sin(latitude)];
}

function atPressure(pressurePa: Float64Array, wantedPa: number) {
  let below = 0;
  while (below < pressurePa.length - 2 && pressurePa[below + 1]! > wantedPa) below++;
  const low = pressurePa[below]!, high = pressurePa[below + 1]!;
  const share = clamp(Math.log(low / wantedPa) / Math.log(low / high), 0, 1);
  return (values: Float64Array) => values[below]! + (values[below + 1]! - values[below]!) * share;
}

// source: rust/src/clouds/column.rs, veils of ice stand where 3.6 (humidity - 0.84) + 0.4 ln(22 water) - 0.14 and patterns with a spread near 0.7 together pass zero
const VEIL = { fromSigma: 0.1, toSigma: 0.45, driest: 0.75, moister: 0.3, spread: 0.7, humidity: 3.6, dry: 0.84, water: 0.4, scale: 22, loss: 0.14 } as const;
// source: rust/src/weather.rs Fine::build, water aloft in kg/m2 left by one unit of condensation over ten hours in the upper layer
const WATER_ALOFT_KG_M2_S = 1.26e7;
const ICE_CLOUD_M = 5000;

export function veilAloft(cover: number): { readonly humidity: number; readonly condensedPerS: number } {
  const share = clamp(cover, 0.02, 0.98), humidity = VEIL.driest + VEIL.moister * share;
  // source: Tukey (1960), the normal quantile within one percent
  const level = VEIL.spread * 4.91 * (share ** 0.14 - (1 - share) ** 0.14);
  const waterKgM2 = Math.exp((level + VEIL.loss - VEIL.humidity * (humidity - VEIL.dry)) / VEIL.water) / VEIL.scale;
  return { humidity, condensedPerS: waterKgM2 / WATER_ALOFT_KG_M2_S };
}

// source: rust/src/clouds/column.rs, middle decks stand where 0.95 (both middle humidities - 0.7) + 0.2 ln(14 water) - 0.5 to 0.72 and the patterns of the air pass zero; storms feed on the lower humidity, which the page's profile keeps
const DECK = { fromSigma: 0.42, toSigma: 0.6, driest: 0.8, moister: 0.22 } as const;
// source: rust/src/weather.rs Fine::build, water left in the layer round 0.48 of the surface pressure over six hours; ESTIMATE, a full deck holds 0.1 kg/m2
const WATER_MIDDLE_KG_M2_S = 7.5e6, DECK_WATER_KG_M2 = 0.1;
// source: rust/src/clouds/column.rs, `cr`, rain of storms in mm a day for each kg/m2 of water in the middle layer, and for each mm a day of the page's own
const STORMS_OF_DECK = 20 / 1.15;

export const deckAloft = (cover: number) => ({ humidity: DECK.driest + DECK.moister * clamp(cover, 0, 1), condensedPerS: DECK_WATER_KG_M2 * clamp(cover, 0, 1) / WATER_MIDDLE_KG_M2_S });

const HIGH_CLOUD_M = 7000, LOW_CLOUD_M = 2500;
const veilOf = ({ sky }: WeatherSample) => sky.sheets.reduce((most, { cover, baseM, iceShare }) => iceShare > 0.5 && baseM > ICE_CLOUD_M ? Math.max(most, cover) : most, 0);
const deckOf = ({ sky }: WeatherSample) => sky.sheets.reduce((most, { cover, baseM }) => baseM > LOW_CLOUD_M && baseM < HIGH_CLOUD_M ? Math.max(most, cover) : most, 0);

function layerOf(profile: VerticalColumnArrays, surfacePa: number, layer: number, gravityScaleM: number, veil: number, deck: number) {
  const pressurePa = layer * surfacePa, at = atPressure(profile.pressurePa, pressurePa);
  const temperatureK = at(profile.temperatureK), vapour = at(profile.mixingRatio), upMS = at(profile.verticalWindMS);
  const humidity = at(profile.relativeHumidity), saturated = vapour / Math.max(humidity, 1e-3);
  const aloft = veil > 0 && layer > VEIL.fromSigma && layer < VEIL.toSigma ? veilAloft(veil) : undefined;
  const middle = deck > 0 && layer > DECK.fromSigma && layer < DECK.toSigma ? deckAloft(deck) : undefined;
  // source: hydrostatic balance, d sigma / dt = -w sigma / H; condensation of rising saturated air, w dq/dz
  return [at(profile.windEastMS), at(profile.windNorthMS), -upMS * layer / gravityScaleM, temperatureK, Math.max(vapour, Math.max(aloft?.humidity ?? 0, middle?.humidity ?? 0) * saturated),
    Math.max(Math.max(upMS, 0) * saturated / VAPOUR_SCALE_M * smoothstep01(0.8, 1, humidity), aloft?.condensedPerS ?? 0, middle?.condensedPerS ?? 0)];
}

// source: OURS, a sky full of storms rains 60 mm a day, as the strongest cells of the simulated tropics do (planet-clouds.md section 2)
const STORMY_MM_DAY = 60;
const convectiveMmDay = ({ sky: { storm } }: WeatherSample) => STORMY_MM_DAY * storm.intensity;

function toFaces(fields: Float32Array, field: number, along: number, up: number, wide: number) {
  const high = wide / 2, places = wide * high;
  for (let layer = 0; layer < LAYERS.length; layer++) {
    const first = (field * LAYERS.length + layer) * places, middles = fields.slice(first, first + places);
    for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
      const next = middles[Math.min(j + up, high - 1) * wide + (i + along) % wide]!;
      fields[first + j * wide + i] = (middles[j * wide + i]! + next) / 2;
    }
  }
}

// source: OURS, as many strips as a common machine has hands; some .2 s each
export const AIR_STRIPS = 6;

export function* airStrip(weather: Weather, waters: Waters, strip: number, truly: (direction: Vector3) => Vector3 = direction => direction, wide = GLOBE_WIDE): Generator<void, Answer<SkyAirStrip>> {
  const high = wide / 2, stripRows = high / AIR_STRIPS, stripPlaces = stripRows * wide;
  const surface = new Float32Array(SURFACE_FIELDS * stripPlaces), fields = new Float32Array(FIELDS * LAYERS.length * stripPlaces);
  const land = new Float32Array(LAND_FIELDS * stripPlaces), pressuresPa = new Float64Array(stripPlaces), row = strip * stripRows;
  const spotAt = (direction: Vector3, radiusM: number) => ({ direction, cellM: radiusM ? Math.PI * radiusM / high : 2e5 });
  const first = weather.at({ ...spotAt(truly(directionOn(0, 0, wide)), 0), heightM: 0 }, 'sustained');
  if (!first.ok) return first;
  const { radiusM } = first.value;
  for (let j = 0; j < stripRows; j++) {
    for (let i = 0; i < wide; i++) {
      const place = j * wide + i, spot = spotAt(truly(directionOn(row + j, i, wide)), row + place > 0 ? radiusM : 0);
      const air = weather.at({ ...spot, heightM: 0 }, 'sustained');
      if (!air.ok) return air;
      const bed = waters.at(spot);
      if (!bed.ok) return bed;
      const { profile, surfacePressurePa, surfaceTemperatureK } = air.value;
      pressuresPa[place] = surfacePressurePa;
      const wet = bed.value.surfacePresent ? 1 : 0;
      const under = [surfacePressurePa, Math.max(0, convectiveMmDay(air.value) - STORMS_OF_DECK * DECK_WATER_KG_M2 * deckOf(air.value)), HOURS_A_DAY * air.value.sky.precipitation.groundRateMmH, 0, wet, 0, surfaceTemperatureK];
      under.forEach((value, field) => { surface[field * stripPlaces + place] = value; });
      if (profile) {
        const scaleM = (profile.heightsM[1]! - profile.heightsM[0]!) / Math.log(profile.pressurePa[0]! / profile.pressurePa[1]!);
        LAYERS.forEach((layer, k) => layerOf(profile, surfacePressurePa, layer, scaleM, veilOf(air.value), deckOf(air.value))
          .forEach((value, field) => { fields[(field * LAYERS.length + k) * stripPlaces + place] = value; }));
      }
      land[place * LAND_FIELDS] = wet ? DEEP_SEA_M : Math.max(weatherSurfaceM(bed.value), 1);
      land[place * LAND_FIELDS + 3] = wet;
    }
    yield;
  }
  return succeeded({ row, radiusM, pressuresPa, surface, fields, land });
}

export function joinAir(strips: readonly SkyAirStrip[], form: 'steady' | 'full' = 'full', wide = GLOBE_WIDE): WeatherGlobe {
  const high = wide / 2, places = wide * high, stripRows = high / AIR_STRIPS, stripPlaces = stripRows * wide;
  const surface = new Float32Array(1 + SURFACE_FIELDS * places), fields = new Float32Array(FIELDS * LAYERS.length * places);
  const land = new Float32Array(LAND_FIELDS * places), { radiusM } = strips[0]!;
  let meanPa = 0;
  surface[0] = wide;
  for (const strip of [...strips].sort((a, b) => a.row - b.row)) {
    const first = strip.row * wide, part = (values: Float32Array, n: number) => values.subarray(n * stripPlaces, (n + 1) * stripPlaces);
    for (const pressurePa of strip.pressuresPa) meanPa += pressurePa / places;
    for (let field = 0; field < SURFACE_FIELDS; field++) surface.set(part(strip.surface, field), 1 + field * places + first);
    for (let n = 0; n < FIELDS * LAYERS.length; n++) fields.set(part(strip.fields, n), n * places + first);
    // source: the maker reads its land from north to south
    for (let j = 0; j < stripRows; j++) land.set(strip.land.subarray(j * wide * LAND_FIELDS, (j + 1) * wide * LAND_FIELDS), (high - 1 - strip.row - j) * wide * LAND_FIELDS);
  }
  toFaces(fields, 0, 1, 0, wide);
  toFaces(fields, 1, 0, 1, wide);
  const snapshots = form === 'steady' ? 1 : SNAPSHOTS;
  const history = new Float32Array(surface.length + snapshots * fields.length);
  history.set(surface);
  for (let snapshot = 0; snapshot < snapshots; snapshot++) history.set(fields, surface.length + snapshot * fields.length);
  return { radiusM, surfacePressurePa: meanPa, history, land, ...form === 'steady' && { steady: true } };
}

export function* weatherGlobe(weather: Weather, waters: Waters, truly?: (direction: Vector3) => Vector3, form: 'sketch' | 'full' = 'full'): Generator<void, Answer<WeatherGlobe>> {
  const wide = form === 'sketch' ? SKETCH_WIDE : GLOBE_WIDE;
  const strips: SkyAirStrip[] = [];
  for (let strip = 0; strip < AIR_STRIPS; strip++) {
    const made = yield* airStrip(weather, waters, strip, truly, wide);
    if (!made.ok) return made;
    strips.push(made.value);
  }
  return succeeded(joinAir(strips, form === 'sketch' ? 'steady' : 'full', wide));
}
