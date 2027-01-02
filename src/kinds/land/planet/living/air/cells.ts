import { add, clamp, unit } from '../../../../../core/math/vec';
import { succeeded } from '../../../../../core/result';
import type { Clouds } from '../../../../../engine/render/volume/clouds/gives';
import { localEastNorth } from '../../../../../makers/land/weather/math';
import type { Weather } from '../../../../../makers/land/weather/gives';
import { waterOn } from '../../../../../core/physics/matter/weather/wet';
import type { Waters } from '../../../../../makers/land/waters/gives';
import type { Answer, Spot } from '../../../../../universe/address/faces';
import { VT_INTERIOR } from '../../../../../universe/web/lattice';

export interface AirCells {
  data: Float32Array;
  width: number;
  layers?: number;
  cellM: number;
  layerM: number;
  sea: boolean;
  ice: boolean;
  pristineIce?: boolean;
  rain: boolean;
  radiusUm?: number;
  variance?: number;
  refractiveIndex?: number;
}

// source: src/kinds/land/weather/rust/src/light/tables/request.rs air_cells, one plane of ground and two layers of four matters
const CLEAR_LAYERS = 2, CLEAR_PLANES = 1 + 4 * CLEAR_LAYERS;

export function* clearCells(cellM: number): Generator<void, Answer<AirCells>> {
  yield;
  return succeeded({ data: new Float32Array(CLEAR_PLANES * VT_INTERIOR ** 2), width: VT_INTERIOR, layers: CLEAR_LAYERS, cellM, layerM: cellM, sea: false, ice: false, rain: false });
}

function edgeTaper(x: number, y: number, half: number): number {
  const edge = Math.max(Math.abs(x), Math.abs(y)) / half;
  const t = clamp((0.9375 - edge) / (0.9375 - 0.6875), 0, 1);
  return t * t * (3 - 2 * t);
}

export function* airCellSteps(clouds: Clouds, weather: Weather, waters: Waters | undefined, spot: Spot, radiusM: number,
  giant = false): Generator<void, Answer<AirCells>> {
  const { direction, cellM } = spot;
  // source: MEASURED, what the weather's own makers do once for a date or a place and not in pieces (#301), on an M3 at a quarter of its speed: the tracks of the storms and the light over the place 1.3 s, the swell that they raise .8 s, the first column of cloud .6 s, and where a column is first read below, the first parcel of cloud 1.6 s
  const here = weather.at({ direction, cellM, heightM: 0 }, 'sustained');
  if (!here.ok) return here;
  yield;
  if (!giant && waters) waters.at({ direction, cellM });
  yield;
  const center = clouds.column({ direction, cellM });
  if (!center.ok) return center;
  const originM = center.value.surfaceM;
  let sea = !giant && (center.value.surfaceReflection ?? 0) > 0;
  if (!giant && waters) {
    const water = waterOn(waters, { direction, cellM });
    if (!water.ok) return water;
    sea = water.value !== undefined && water.value.iceCoverShare < 1;
  }
  const { east, north } = localEastNorth(direction);
  const width = VT_INTERIOR, plane = width * width, volume = plane * width, half = width * cellM / 2;
  const data = new Float32Array(plane + 4 * volume);
  const columns = [];
  let topM = cellM;
  for (let i = 0; i < plane; i++) {
    yield;
    const x = (i % width + 0.5 - width / 2) * cellM;
    const y = (Math.floor(i / width) + 0.5 - width / 2) * cellM;
    const up = unit(add(add(direction, east, x / radiusM), north, y / radiusM));
    const column = clouds.column({ direction: up, cellM });
    if (!column.ok) return column;
    data[i] = giant ? 0 : column.value.surfaceM - originM;
    const reading = weather.at({ direction: up, cellM, heightM: 0 }, 'sustained');
    if (!reading.ok) return reading;
    const { wind: { mixedDepthM }, relativeHumidity, sky: { fog } } = reading.value;
    // source: makers/land/weather/sky/precip.ts, Koschmieder hygroscopic haze excess over dry baseline.
    const mistBaseKm = fog.extinctionPerKm > 0 ? 0
      : Math.max(0, 0.045 * Math.pow(1 - Math.min(relativeHumidity, 0.97), -0.6) - 0.065);
    columns.push({ column: column.value, taper: edgeTaper(x, y, half), mixedDepthM, mistBaseKm });
    topM = Math.max(topM, column.value.topM, mixedDepthM);
  }
  const layerM = topM / width;
  let ice = false, rain = false, weightedRadius = 0, weightedIndex = 0, drops = 0;
  for (const [i, { column, taper, mixedDepthM, mistBaseKm }] of columns.entries()) {
    if (taper <= 0) continue;
    for (let k = 0; k < width; k++) {
      yield;
      const lowM = k * layerM, highM = (k + 1) * layerM;
      const medium = column.sample(lowM, highM);
      const at = plane + k * plane + i;
      const frozen = medium.extinctionPerKm * medium.iceShare * taper;
      const liquid = (medium.extinctionPerKm - medium.extinctionPerKm * medium.iceShare) * taper;
      const dampM = Math.max(0, Math.min(highM, mixedDepthM) - lowM);
      const dampKm = mixedDepthM > 0 ? mistBaseKm * (dampM / layerM) * Math.exp(-(lowM + highM) / (2 * mixedDepthM)) : 0;
      const rainKm = medium.rainPerKm * taper;
      data[at] = liquid;
      data[at + volume] = frozen;
      data[at + 2 * volume] = dampKm * taper;
      data[at + 3 * volume] = rainKm;
      ice ||= frozen > 0;
      rain ||= rainKm > 0;
      weightedRadius += liquid * medium.radiusUm;
      weightedIndex += liquid * medium.refractiveIndex;
      drops += liquid;
    }
  }
  return succeeded({ data, width, cellM, layerM, sea, ice, rain,
    ...drops > 0 && { radiusUm: weightedRadius / drops, refractiveIndex: weightedIndex / drops } });
}
