import { PlaneGrid } from '../../../../core/memory/plane-grid';
import { succeeded } from '../../../../core/result';
import { dcos, dsin } from '../../../../makers/shared/motion/det';
import type { CompiledBody } from '../../../../makers/shared/motion/record';
import type { TrackWay } from '../../../../makers/shared/motion/track';
import type { Answer } from '../../../../universe/address/faces';
import type { Underfoot } from './asked';
import { STRETCH_S } from './kept';

// source: ESTIMATE, feet are set on ground read twice for each length of a leg, and no finer than a hand; whole powers of two let the animals of a herd read the same spots; a foot comes down within half a leg of its place at rest and no more than two seconds before or after; land departs from a straight line between two readings by a thirtieth of the way between them
const PER_LEG = 2, LEAST_M = 0.1, SPARE_LEGS = 0.5, STRAIGHT = 30, AROUND_S = 2, WIDE = 65536;
const nodeOf = (i: number, j: number) => (i + WIDE / 2) * WIDE + j + WIDE / 2;

export function groundAlong(way: TrackWay, body: CompiledBody, sample: number, errorM: number, heightsAt: (cellM: number) => (xM: number, yM: number) => Answer<number>): Answer<Underfoot> {
  const cellM = 2 ** Math.round(Math.log2(Math.max(LEAST_M, body.hipHeightM / PER_LEG, STRAIGHT * errorM))), found = new Map<number, number>(), heightAt = heightsAt(cellM);
  const last = way.xM.length - 1, round = Math.ceil(AROUND_S / way.stepS), from = Math.max(0, Math.floor(sample) - round), until = Math.min(last, Math.ceil(sample + STRETCH_S / way.stepS) + round), spare = SPARE_LEGS * body.hipHeightM;
  const wideM = Math.max(0, ...body.legs.map(({ restFootM }) => Math.abs(restFootM[1]))) + spare, longM = Math.max(body.trunkHalfLengthM, ...body.legs.map(({ restFootM }) => Math.abs(restFootM[0]))) + spare;
  for (let s = from; s <= until; s++) {
    const yaw = way.yawRad[s]!, cy = dcos(yaw), sy = dsin(yaw), next = Math.min(s + 1, last), goneM = Math.hypot(way.xM[next]! - way.xM[s]!, way.yM[next]! - way.yM[s]!);
    const alongs = Math.ceil((2 * longM + goneM) / cellM), sides = Math.ceil(2 * wideM / cellM);
    for (let a = 0; a <= alongs; a++) for (let b = 0; b <= sides; b++) {
      const along = a * cellM - longM, side = b * cellM - wideM, i = Math.floor((way.xM[s]! + cy * along - sy * side) / cellM), j = Math.floor((way.yM[s]! + sy * along + cy * side) / cellM);
      for (const [x, y] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]] as const) {
        const node = nodeOf(x, y);
        if (found.has(node)) continue;
        const height = heightAt(x * cellM, y * cellM);
        if (!height.ok) return height;
        found.set(node, height.value);
      }
    }
  }
  return succeeded({ cellM, nodes: [...found.keys()], heightsM: [...found.values()] });
}

export function heightsOver({ cellM, nodes, heightsM }: Underfoot): (xM: number, yM: number) => number {
  const known = new Map(nodes.map((node, i) => [node, heightsM[i]!])), mean = heightsM.reduce((sum, h) => sum + h, 0) / Math.max(1, heightsM.length);
  const grid = new PlaneGrid(cellM, (i, j) => known.get(nodeOf(i, j)) ?? mean);
  return (x, y) => grid.at(x, y);
}
