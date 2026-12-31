import { sub, type Vector3 } from '../../../../core/math/vec';
import { smoothstep01 } from '../../../../core/math/smooth';
import { parsecCm, protonG, solarMassG } from '../../../../core/physics/constants';
import { convert, positionAt, type Frame, type Vec3 } from '../../../../core/physics/frames/coordinates';
import { SOLAR_OH } from '../../../../core/physics/light/spectrum/abundances';
import { randF32 } from '../../../../core/random/rng';
import type { NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import { TAU_PER_H } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/map-parts';
import { STREAM_PHOTO_KNOTS } from '../../../../universe/stream/names';
import { CLOUD_KEEPS } from './layout';

// source: OURS, the clouds that show a size: from LEAST_PX of radius on, whole from half as much more, and no more than a cell of the march can hold
const LEAST_PX = 5, WHOLE = 1.5, MOST = 600;
// source: OURS, clouds are chosen anew when the eye has gone this share of the way to the nearest
const MOVED = .04;
// source: Koda et al. (2006), clouds of the Milky Way are twice as long as wide, along no direction; ESTIMATE, the third axis between
const AXES: Vector3 = [1.35, .95, .78];
// source: Cox (2000), gas weighs 1.36 times its hydrogen, an atom 1.00728 protons and an electron
const MASS_PER_H = 1.36 * 1.00728 * protonG;
const LEAST_SHARE = .05;

export interface DarkClouds {
  readonly key: string;
  readonly count: number;
  /** Four rows each: the middle and the depth at V over the whole cloud, then three axes with their widths. */
  readonly rows: Float32Array;
  readonly spheres: Float64Array;
  /** What is left of the clumped gas of the map beside the clouds that are drawn, by the root of the distance over `reach`. */
  readonly keeps: Float32Array;
  readonly reach: number;
}

export interface CloudsSeen { readonly eyePc: Vec3; readonly focalPx: number; readonly clumpedMsun: number; readonly galaxyFrame: Frame; readonly frame: Frame }

const isCloud = ({ form, massMsun = 0, radiusPc }: NebulaNear) => form === 'dark-cloud' && massMsun > 0 && radiusPc > 0;

function turned(seed: number): readonly Vector3[] {
  const u = (i: number) => randF32(seed >>> 0, STREAM_PHOTO_KNOTS, 77, i), z = 2 * u(0) - 1, a = 2 * Math.PI * u(1), r = Math.sqrt(1 - z * z), long: Vector3 = [r * Math.cos(a), r * Math.sin(a), z];
  const side: Vector3 = Math.abs(z) < .9 ? [0, 0, 1] : [1, 0, 0], cross = (p: Vector3, q: Vector3): Vector3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const raw = cross(long, side), size = Math.hypot(...raw), wide = raw.map(x => x / size) as Vector3;
  return [long, wide, cross(long, wide)];
}

export class CloudChoice {
  private from?: readonly NebulaNear[];
  private clouds: readonly NebulaNear[] = [];
  private at?: { readonly eyePc: Vec3; readonly focalPx: number; readonly frame: Frame; readonly clumpedMsun: number; readonly nearestPc: number };
  private last?: DarkClouds;
  private made = 0;

  of(children: readonly NebulaNear[], { eyePc, focalPx, clumpedMsun, galaxyFrame, frame }: CloudsSeen): DarkClouds | undefined {
    if (this.from !== children) { this.from = children; this.clouds = children.filter(isCloud); this.at = undefined; }
    const { at } = this;
    if (at && at.focalPx === focalPx && at.frame === frame && at.clumpedMsun === clumpedMsun && Math.hypot(...sub(at.eyePc, eyePc)) <= MOVED * at.nearestPc) return this.last;
    const seen = this.clouds.map(cloud => { const farPc = Math.hypot(...sub(cloud.atPc, eyePc)); return { cloud, farPc, px: focalPx * cloud.radiusPc / Math.max(farPc, .01 * cloud.radiusPc) }; });
    const shown = seen.filter(({ px }) => px > LEAST_PX).sort((a, b) => b.px - a.px).slice(0, MOST);
    // source: OURS, where more clouds show a size than are drawn, the smallest of those drawn stand at nothing, so that none comes or goes at once
    const leastPx = shown.length === MOST ? shown.at(-1)!.px : LEAST_PX, weight = (px: number) => smoothstep01(leastPx, WHOLE * leastPx, px);
    this.at = { eyePc, focalPx, frame, clumpedMsun, nearestPc: Math.max(1, Math.min(...shown.map(({ farPc, cloud }) => Math.max(farPc, .2 * cloud.radiusPc)))) };
    if (!shown.length || !(clumpedMsun > 0)) return this.last = undefined;
    const reachPc = 1.01 * Math.max(...shown.map(({ farPc }) => farPc)), all = new Float64Array(CLOUD_KEEPS), drawn = new Float64Array(CLOUD_KEEPS);
    const total = this.clouds.reduce((sum, { massMsun }) => sum + massMsun!, 0), share = Math.min(1 - LEAST_SHARE, total / clumpedMsun);
    for (const { cloud, farPc, px } of seen) {
      const i = Math.round((CLOUD_KEEPS - 1) * Math.sqrt(farPc / reachPc));
      if (i >= CLOUD_KEEPS) continue;
      all[i]! += cloud.massMsun!;
      drawn[i]! += cloud.massMsun! * weight(px);
    }
    const rows = new Float32Array(16 * shown.length), spheres = new Float64Array(4 * shown.length), unitCm = frame.unitPc * parsecCm;
    shown.forEach(({ cloud: { atPc, seed, radiusPc, massMsun, oxygenOh12 = SOLAR_OH }, px }, i) => {
      const middle = convert(positionAt(galaxyFrame, atPc.map(x => x / galaxyFrame.unitPc) as Vec3), frame).offset, wide = radiusPc / Math.SQRT2 / frame.unitPc;
      const depth = massMsun! * solarMassG / MASS_PER_H * TAU_PER_H / parsecCm * 10 ** (oxygenOh12 - SOLAR_OH) / unitCm ** 2;
      rows.set([...middle, depth * weight(px)], 16 * i);
      turned(seed).forEach((axis, k) => rows.set([...axis, wide * AXES[k]!], 16 * i + 4 * (k + 1)));
      spheres.set([...middle, 4.5 * wide * AXES[0]], 4 * i);
    });
    const keeps = Float32Array.from(all, (sum, i) => sum > 0 ? 1 - share * drawn[i]! / sum : 1);
    keeps[CLOUD_KEEPS - 1] = 1;
    return this.last = { key: `clouds ${++this.made}`, count: shown.length, rows, spheres, keeps, reach: reachPc / frame.unitPc };
  }
}
