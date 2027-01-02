// source: cloud/giant-descent scene.py (amounts): the one rule from the weather seen from orbit to the cloud met on the way down.
import { interp } from '../../../../../core/math/table';
import { clamp, PI, TAU } from '../../../../../core/math/vec';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import type { GiantRecord } from '../../../../../makers/land/weather/records';
import type { MapWork } from '../jobs/work';
import type { Kind } from '../kinds';
import { ramp, type Grain } from './grain';

export interface Seen {
  readonly cloud: number;
  readonly dye: number;
  readonly open: number;
  readonly speckle: number | null;
}

function texel(layer: Uint8Array, w: number, h: number, lon: number, lat: number, channel: number): number {
  const u = lon / TAU * w - 0.5, v = clamp((lat / PI + 0.5) * h - 0.5, 0, h - 1);
  const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
  const at = (x: number, y: number) => layer[4 * (Math.min(y, h - 1) * w + ((x % w) + w) % w) + channel]!;
  return ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g) / 255;
}

// source: the map holds where a column of the light tables is; undone here to the painter's cloud and dye (paint.ts, axes).
export function seenOnMap(map: MapWork, kind: Kind, direction: Vector3, footprintRad: number): Seen {
  const level = clamp(Math.round(Math.log2(Math.max(footprintRad, 1e-9) / (PI / map.rows))), 0, map.levels.length - 1);
  const { size: [w, h], layers } = map.levels[level]!;
  const lon = Math.atan2(direction[1], direction[0]), lat = Math.asin(clamp(direction[2], -1, 1));
  const x = texel(layers[0]!, w, h, lon, lat, 0), y = texel(layers[0]!, w, h, lon, lat, 1);
  const second = layers[1];
  const open = second ? texel(second, w, h, lon, lat, 0) : 0;
  const speckle = second ? (texel(second, w, h, lon, lat, 1) - 0.8) / 0.2 : null;
  if (kind.far) return { cloud: x * 4 - 1.5, dye: y * 8 - 4, open, speckle };
  const D = kind.depths, steps = D.map((_, i) => i), depth = interp(x * (D.length - 1), steps, D);
  const cloud = D[0]! > 0 ? Math.log(depth / D[0]!) / Math.log(D[D.length - 1]! / D[0]!) : depth / D[D.length - 1]!;
  return { cloud: clamp(cloud, 0, 1), dye: interp(y * (kind.dyes.length - 1), kind.dyes.map((_, i) => i), kind.dyes), open, speckle };
}

export interface Amounts {
  readonly decks: readonly [number, number, number];
  readonly storm: number;
  readonly leanEast: number;
  readonly leanNorth: number;
}

export function amountsOf(seen: Seen, kind: Kind, record: GiantRecord, direction: Vector3, grain: Grain, unit: number): Amounts {
  const latDeg = Math.asin(clamp(direction[2], -1, 1)) * 180 / PI;
  const n1 = grain.flat(40 * unit, 90, 0, 0), n2 = seen.speckle ?? grain.flat(40 * unit, 91, 0, 0), n3 = grain.flat(40 * unit, 92, 0, 0);
  const wind = interp(latDeg, record.jetLats, record.jetWinds);
  const leanEast = clamp(0.75 * Math.tanh(wind / 90) + 0.12 * n1, -1.1, 1.1), leanNorth = 0.16 * n2;
  const c = seen.cloud;
  if (kind.far) {
    return { decks: [clamp(1.1 * ramp(-0.1, 1.1, c), 0, 1.15), clamp(0.62 + 0.18 * n2 - 0.12 * n1, 0, 1.1), clamp(0.56 + 0.2 * n1 + 0.16 * n3, 0, 1.1)],
      storm: clamp(0.06 * ramp(0.3, 1.6, n2), 0, 0.9), leanEast, leanNorth };
  }
  const ice = !(kind.depths[0]! > 0), open = clamp(seen.open / 0.58, 0, 1);
  const top = ice ? clamp(1.15 * c ** 0.7, 0, 1.1) : clamp(0.10 + 0.98 * ramp(0.10, 1, c), 0, 1.15);
  const second = ice ? clamp(0.95 - 0.10 * seen.dye / 5.5 * 4 + 0.06 * n2, 0, 1.1) : clamp(0.66 + 0.17 * n2 - 0.10 * n1 + 0.10 * n3, 0, 1.1);
  const calm = interp(latDeg, record.bandLats, record.bandRoughs);
  return {
    decks: [top * (1 - open), second * (1 - 0.93 * open), clamp(0.56 + 0.20 * n1 + 0.16 * n3, 0, 1.15) * (1 - 0.97 * open)],
    storm: clamp(0.16 * calm * calm * ramp(0.3, 1.6, n2 + 0.5 * n3), 0, 0.75) * (1 - open) * (ice ? 0.5 : 1),
    leanEast, leanNorth,
  };
}
