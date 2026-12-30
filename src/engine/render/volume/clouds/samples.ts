import { axisOf, faceOf } from '../../../../core/math/geometry/cube';
import { each } from '../../../../core/math/geometry/components';
import { add, dot, len, sub, type Vector3 } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { VT_INTERIOR } from '../../../../universe/web/lattice';
import type { FlatSpace } from '../../debug-picture/scene';
import type { CloudColumn } from './gives';
import { sweep } from './sweep';
import { meanVoxel } from './voxel';

export interface LitBrick {
  readonly leastM: Vector3;
  readonly edgeM: number;
  readonly side: number;
  readonly slot?: number;
  readonly surfaceM: number;
  readonly layers: number[];
  readonly density: Float32Array;
  readonly samples: number;
  readonly groundPass: number;
  readonly groundStart: number;
  readonly axis: number;
}
export interface CloudSpace extends FlatSpace { readonly cloudBricks: LitBrick[] }

export function litBrick(column: CloudColumn, leastM: Vector3, edgeM: number, eyeM: Vector3, bands: Bands, slot?: number, sideLimit: number = slot === undefined ? 1 : VT_INTERIOR): Answer<LitBrick> {
  if (!Number.isSafeInteger(sideLimit) || sideLimit < 1)
    return failed({ kind: 'outside-law', law: 'cloud grid', says: 'Give a positive whole number of cells across the brick.' });
  const { up } = column;
  const layers: number[] = [], densities: number[] = [];
  const side = Math.min(sideLimit, Math.max(1, Math.ceil(edgeM / column.cellM)));
  const voxelM = edgeM / side;
  const axis = axisOf(faceOf(up).face);
  const opened = sweep(column, eyeM, bands, leastM, axis, side * 2, voxelM / 2);
  if (!opened.ok) return opened;
  const fine = opened.value;
  const { surfaceM, boundariesM } = fine;
  const lowM = len(each(i => Math.max(leastM[i]!, -leastM[i]! - edgeM, 0))) - surfaceM;
  const highM = len(each(i => Math.max(Math.abs(leastM[i]!), Math.abs(leastM[i]! + edgeM)))) - surfaceM;
  const lands = lowM <= 0 && highM >= 0;
  if (lands) {
    const ground = fine.slice(0, 0);
    if (!ground.ok) return ground;
  }
  const stacks = [];
  for (let i = 1; i < boundariesM.length; i++) {
    const baseM = Math.max(lowM, boundariesM[i - 1]!);
    const topM = Math.min(highM, boundariesM[i]!);
    if (topM <= baseM || (!column.varying && column.empty?.(baseM, topM))) continue;
    const fogBand = baseM === 0 && column.fogDepthM !== undefined && column.fogDepthM > 0;
    const stepM = fogBand ? Math.min(voxelM, Math.max(16, column.fogDepthM! * 0.35)) : voxelM;
    const minLevels = fogBand ? Math.min(side, 8) : side >= 4 && topM - baseM > 50 ? Math.min(side, 6) : 1;
    const levels = Math.min(side, Math.max(minLevels, Math.ceil((topM - baseM) / stepM)));
    const thicknessM = (topM - baseM) / levels;
    const planes = [];
    for (let j = 0; j < 2 * levels; j++) {
      const plane = fine.slice(baseM + thicknessM * j / 2, baseM + thicknessM * (j + 1) / 2);
      if (!plane.ok) return plane;
      planes.push(plane.value);
    }
    stacks.push({ baseM, topM, levels, thicknessM, planes });
  }
  const ground = fine.light();
  if (!ground.ok) return ground;
  function index(x: number, y: number, child: number) {
    return x * 2 + (child & 1) + (y * 2 + (child >> 1)) * 2 * side;
  }
  for (const { baseM, topM, levels, thicknessM, planes } of stacks) {
    const start = densities.length / 4;
    let filled = false;
    for (let j = 0; j < levels; j++) {
      const midM = baseM + (j + 0.5) * thicknessM;
      for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
        const depths: number[] = [];
        let colour: Vector3 = [0, 0, 0];
        for (let child = 0; child < 4; child++) {
          const k = index(x, y, child);
          const inward = dot(sub(fine.point(k, midM), eyeM), up) < 0;
          const first = planes[2 * j + Number(inward)]!, last = planes[2 * j + Number(!inward)]!;
          const depth = first.depth[k]!;
          colour = add(colour, first.source[k]!, -Math.expm1(-depth));
          colour = add(colour, last.source[k]!, Math.exp(-depth) * -Math.expm1(-last.depth[k]!));
          depths.push(depth + last.depth[k]!);
        }
        const { source, perM } = meanVoxel(depths, colour, thicknessM);
        densities.push(...source, perM);
        if (perM > 0) filled = true;
      }
    }
    if (!filled) {
      densities.length = start * 4;
      continue;
    }
    const previous = layers.length - 8;
    const linked = previous >= 0 && layers[previous + 1] === baseM;
    const belowM = linked ? layers[previous + 3]! : 0;
    if (linked) layers[previous + 6] = thicknessM;
    layers.push(baseM, topM, start, thicknessM, levels, belowM, 0, 0);
  }
  let groundPass = 1;
  const groundStart = densities.length / 4;
  if (lands) {
    let total = 0;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      let pass = 0;
      for (let child = 0; child < 4; child++) pass += ground.value[index(x, y, child)]! / 4;
      densities.push(0, 0, 0, pass);
      total += pass;
    }
    groundPass = total / (side * side);
  }
  return succeeded({ groundPass, groundStart, axis, leastM, edgeM, side, slot: layers.length ? slot : undefined,
    surfaceM, layers, density: new Float32Array(densities), samples: fine.samples });
}
