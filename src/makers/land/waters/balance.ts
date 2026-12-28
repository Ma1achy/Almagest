import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Moment } from '../../../universe/time/clock';
import { eastNorthAt } from './compass';
import type { CurrentPart, CurrentReading } from './sea/currents';
import type { WatersFace, WatersFault } from './face';
import { failed, succeeded, type Result } from '../../../core/result';

const PARTS = ['whole', 'wind', 'rounds', 'deep', 'tide', 'whirls', 'rise'] as const;
export type BalancedPart = typeof PARTS[number];

export interface DepthBalance {
  readonly depthM: number;
  readonly boxes: number;
  readonly leftShare: Readonly<Record<BalancedPart, number>>;
}

const HALF_M = 5000;

interface Face { readonly side: 'e' | 'w' | 'n' | 's' | 'top' | 'bottom'; readonly out: 1 | -1; readonly areaM2: number }

function through(part: BalancedPart, f: Face, c: CurrentReading): number {
  if (f.side === 'top' || f.side === 'bottom') return part === 'whole' || part === 'rise' ? f.out * c.upMS * f.areaM2 : 0;
  if (part === 'rise') return 0;
  const [e, n] = part === 'whole' ? [c.eastMS, c.northMS] : c.parts[part as CurrentPart];
  return f.out * (f.side === 'e' || f.side === 'w' ? e : n) * f.areaM2;
}

export function waterBalance(face: WatersFace, at: Moment, places: number, depthsM: readonly number[]): Result<readonly DepthBalance[], WatersFault> {
  const radiusM = face.world.radiusM, a = HALF_M / radiusM;
  const told: DepthBalance[] = [];
  for (const depthM of depthsM) {
    const halfHighM = depthM / 2;
    const net = new Map<BalancedPart, number>(), gross = new Map<BalancedPart, number>();
    let boxes = 0;
    for (let i = 0; i < places; i++) {
      const z = 1 - (2 * i + 1) / places, lon = i * 2.399963229728653, r = Math.sqrt(1 - z * z);
      const middle: Vector3 = [r * Math.cos(lon), r * Math.sin(lon), z];
      if (Math.abs(z) > 0.95) continue;
      const [east, north] = eastNorthAt(middle);
      const beside = (way: Vector3, by: number): Vector3 => {
        const v: Vector3 = [middle[0] + way[0] * by, middle[1] + way[1] * by, middle[2] + way[2] * by];
        const l = Math.hypot(...v);
        return [v[0] / l, v[1] / l, v[2] / l];
      };
      const acrossAt = (d: Vector3) => Math.hypot(d[0], d[1]) / r;
      const n = beside(north, a), s = beside(north, -a);
      const sideM2 = 2 * HALF_M * 2 * halfHighM, lidM2 = (2 * HALF_M) ** 2;
      const faces: readonly [Face, Vector3, number][] = [
        [{ side: 'e', out: 1, areaM2: sideM2 }, beside(east, a), depthM],
        [{ side: 'w', out: -1, areaM2: sideM2 }, beside(east, -a), depthM],
        [{ side: 'n', out: 1, areaM2: sideM2 * acrossAt(n) }, n, depthM],
        [{ side: 's', out: -1, areaM2: sideM2 * acrossAt(s) }, s, depthM],
        [{ side: 'top', out: 1, areaM2: lidM2 }, middle, depthM - halfHighM],
        [{ side: 'bottom', out: -1, areaM2: lidM2 }, middle, depthM + halfHighM],
      ];
      const read: [Face, CurrentReading][] = [];
      for (const [f, dir, deepM] of faces) {
        const res = face.at({ dir, subSurfaceDepthM: deepM, footprintM: HALF_M }, at);
        if (!res.ok) return failed(res.error);
        if (res.value.bodyKind !== 'sea' || res.value.depthM <= depthM + halfHighM) break;
        read.push([f, res.value.current]);
      }
      if (read.length < faces.length) continue;
      boxes++;
      for (const part of PARTS) {
        let left = 0, crossed = 0;
        for (const [f, c] of read) {
          const q = through(part, f, c);
          left += q;
          crossed += Math.abs(q);
        }
        net.set(part, (net.get(part) ?? 0) + Math.abs(left));
        gross.set(part, (gross.get(part) ?? 0) + crossed);
      }
    }
    const share = (p: BalancedPart) => (gross.get(p) ? net.get(p)! / gross.get(p)! : 0);
    told.push({ depthM, boxes, leftShare: Object.fromEntries(PARTS.map(p => [p, share(p)])) as Record<BalancedPart, number> });
  }
  return succeeded(told);
}
