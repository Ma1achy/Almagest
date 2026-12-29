import { dot, len, sub, type Vector3 } from '../../../../../core/math/vec';
import { ground, type Body } from '../../../terrain/history/ground/surface';
import { shown, smooth } from '../../../terrain/noise';
import { blank } from '../../../terrain/patterns/tiles';
import type { Sheet } from './relief';

export interface Skin {
  centre: Vector3;
  reachM: number;
  east: Vector3;
  north: Vector3;
  gradient: Vector3;
  hollow: number;
  rock: Body;
  state: Float64Array;
  depthM: number;
}

export interface Surface {
  h: Float64Array;
  share: Float32Array;
  sent: Float32Array;
  way: Uint8Array;
  water: Float32Array;
  wet: Float32Array;
  depthM: Float32Array;
}

// source: terrain/history/ground/surface, widest 1.9 m lump in loose cover
export const COVER_LENGTH_M = 1.9;

export function weatherSurface(skins: readonly Skin[], radiusM: number, cellM: number, sheet: Sheet, direction: (i: number) => Vector3, traces?: import('./traces').Traces) {
  const visible = shown(COVER_LENGTH_M, cellM);
  if (!visible) return;
  const n = sheet.h.length;
  const depthM = new Float32Array(n);
  const share = new Float32Array(n), sent = new Float32Array(n * 3), wet = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = direction(i);
    let total = 0, height = 0, red = 0, green = 0, blue = 0, damp = 0, depth = 0;
    for (const skin of skins) {
      const distanceM = len(sub(d, skin.centre)) * radiusM;
      if (distanceM >= skin.reachM) continue;
      const weight = smooth(1, 0.8, distanceM / skin.reachM);
      const x = dot(d, skin.east) * radiusM, y = dot(d, skin.north) * radiusM;
      const z = sheet.h[i]!, slope = len(skin.gradient), up = 1 / Math.sqrt(1 + slope * slope);
      const gx = dot(skin.gradient, skin.east), gy = dot(skin.gradient, skin.north);
      const sample = blank();
      ground(skin.state, skin.rock, {
        x, y, z, slope, gx, gy, fp: cellM, up, nx: -gx * up, ny: -gy * up, nz: up,
        observe: traces?.index === i ? traces.observe(skin, weight) : undefined,
        solid: false, k: 0, at: z, z0: z, cut: 0, hollow: () => skin.hollow, rise: () => -skin.hollow,
      }, sample);
      height += weight * sample.h;
      red += weight * sample.r;
      green += weight * sample.g;
      blue += weight * sample.b;
      depth += weight * skin.depthM;
      damp += weight * (skin.depthM > 0 ? 1 : sample.wet);
      total += weight;
    }
    if (total > 0) {
      const part = visible * Math.min(total, 1);
      if (traces?.index === i) traces.finish(total, part);
      sheet.h[i]! += height / total * part;
      share[i] = part;
      sent.set([red / total, green / total, blue / total], 3 * i);
      wet[i] = damp / total;
      depthM[i] = depth / total;
    }
  }
  sheet.skin = { h: sheet.h, share, sent, wet, depthM, way: new Uint8Array(n), water: new Float32Array(n) };
}
