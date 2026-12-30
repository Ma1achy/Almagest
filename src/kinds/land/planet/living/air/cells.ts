import { add, clamp, unit } from '../../../../../core/math/vec';
import { succeeded } from '../../../../../core/result';
import type { Clouds } from '../../../../../engine/render/volume/clouds/gives';
import { localEastNorth } from '../../../../../makers/land/weather/math';
import type { Weather } from '../../../../../makers/land/weather/gives';
import type { Waters } from '../../../../../makers/land/waters/gives';
import type { Answer, Spot } from '../../../../../universe/address/faces';
import { VT_INTERIOR } from '../../../../../universe/web/lattice';

export interface AirCells {
  data: Float32Array;
  width: number;
  cellM: number;
  layerM: number;
  sea: boolean;
  ice: boolean;
  rain: boolean;
  radiusUm?: number;
  refractiveIndex?: number;
}

function edgeTaper(x: number, y: number, half: number): number {
  const edge = Math.max(Math.abs(x), Math.abs(y)) / half;
  const t = clamp((0.9375 - edge) / (0.9375 - 0.6875), 0, 1);
  return t * t * (3 - 2 * t);
}

export function airCells(clouds: Clouds, weather: Weather, waters: Waters | undefined, spot: Spot, radiusM: number,
  giant = false): Answer<AirCells> {
  const { direction, cellM } = spot;
  const center = clouds.column({ direction, cellM });
  if (!center.ok) return center;
  const originM = center.value.surfaceM;
  let sea = !giant && (center.value.surfaceReflection ?? 0) > 0;
  if (!giant && waters) {
    const water = waters.at({ direction, cellM });
    if (!water.ok) return water;
    sea = water.value.surfacePresent && water.value.iceCoverShare < 1;
  }
  const { east, north } = localEastNorth(direction);
  const width = VT_INTERIOR, plane = width * width, volume = plane * width, half = width * cellM / 2;
  const data = new Float32Array(plane + 4 * volume);
  const columns = [];
  let topM = cellM;
  for (let i = 0; i < plane; i++) {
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
  columns.forEach(({ column, taper, mixedDepthM, mistBaseKm }, i) => {
    if (taper <= 0) return;
    for (let k = 0; k < width; k++) {
      const lowM = k * layerM, highM = (k + 1) * layerM;
      const medium = column.sample(lowM, highM);
      const at = plane + k * plane + i;
      const frozen = medium.extinctionPerKm * medium.iceShare * taper;
      const liquid = (medium.extinctionPerKm - medium.extinctionPerKm * medium.iceShare) * taper;
      const dampM = Math.max(0, Math.min(highM, mixedDepthM) - lowM);
      const dampKm = mixedDepthM > 0 ? mistBaseKm * (dampM / layerM) * Math.exp(-(lowM + highM) / (2 * mixedDepthM)) : 0;
      const mistKm = (medium.dustOpticalDepth / (layerM / 1000) + dampKm) * taper;
      const rainKm = medium.rainPerKm * taper;
      data[at] = liquid;
      data[at + volume] = frozen;
      data[at + 2 * volume] = mistKm;
      data[at + 3 * volume] = rainKm;
      ice ||= frozen > 0;
      rain ||= rainKm > 0;
      weightedRadius += liquid * medium.radiusUm;
      weightedIndex += liquid * medium.refractiveIndex;
      drops += liquid;
    }
  });
  return succeeded({ data, width, cellM, layerM, sea, ice, rain,
    ...drops > 0 && { radiusUm: weightedRadius / drops, refractiveIndex: weightedIndex / drops } });
}
