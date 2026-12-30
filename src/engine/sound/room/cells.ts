import { byName, inSpace } from '../../../core/random/chain';
import { bandsOf } from '../../../makers/shared/sound/wave/bands';
import { scale as mul, sub, len, add as along, type Vector3 } from '../../../core/math/vec';
import type { Metres, Tail, UnitVec3 } from './faces';
import { letThrough } from './surface';
import { emptyTail, pointing, traceTail, type TailDetail, type TailOptions } from '../mix/tail';
import type { SoundWorld } from '../world';

export type Cell = readonly [x: number, y: number, z: number];
export const cellOf = (place: UnitVec3, wideM: Metres): Cell => [Math.floor(place[0] / wideM), Math.floor(place[1] / wideM), Math.floor(place[2] / wideM)];
export const middleOf = (cell: Cell, wideM: Metres): Vector3 => [(cell[0] + 0.5) * wideM, (cell[1] + 0.5) * wideM, (cell[2] + 0.5) * wideM];
export const cellSeed = (universeSeed: number, frameId: string, cell: Cell, wideM: Metres): number => inSpace(byName(universeSeed, 'place', frameId), 'place', Math.max(0, Math.round(Math.log2(wideM))), ...cell);

function cellsAround(place: UnitVec3, wideM: Metres): { cell: Cell; weight: number }[] {
  const at = place.map(x => x / wideM - 0.5), low = at.map(Math.floor), part = at.map((x, i) => x - low[i]!), out: { cell: Cell; weight: number }[] = [];
  for (let k = 0; k < 8; k++) {
    const up = [k & 1, k >> 1 & 1, k >> 2 & 1], weight = up.reduce((w, u, i) => w * (u ? part[i]! : 1 - part[i]!), 1);
    if (weight > 1e-6) out.push({ cell: [low[0]! + up[0]!, low[1]! + up[1]!, low[2]! + up[2]!], weight });
  }
  return out;
}

const MIDDLE_HZ = 500;
function hears(world: SoundWorld, ear: Vector3, there: Vector3): number {
  const here = world.medium(ear), other = world.medium(there), way = sub(there, ear), far = len(way);
  if (!here || other?.kind !== here.kind) return 0;
  if (far < 0.04) return 1;
  const hit = world.ray(ear, mul(way, 1 / far), far - 0.02);
  if (!hit) return 1;
  return hit.surface && hit.thickM ? letThrough(here, other, hit.surface, hit.thickM, MIDDLE_HZ, 1) : 0;
}

export function mixTails(parts: readonly { tail: Tail; weight: number }[]): Tail {
  const [first] = parts, all = parts.reduce((sum, p) => sum + p.weight, 0);
  if (!first || all === 0) return emptyTail();
  let from: Vector3 = [0, 0, 0], heard = 0, size = 0;
  for (const { tail, weight } of parts) {
    const much = weight * tail.energy.reduce((sum, step) => sum + step.reduce((a, b) => a + b, 0), 0);
    if (tail.direction) from = along(from, [...tail.direction], much * tail.directionShare);
    heard += much; size += weight * tail.size / all;
  }
  return { stepS: first.tail.stepS, energy: first.tail.energy.map((_, t) => bandsOf(b => parts.reduce((sum, p) => sum + p.weight * p.tail.energy[t]![b]!, 0) / all)), ...pointing(from, heard), size };
}

export interface CellsHeard { readonly tail: Tail; readonly hitsByStuff: Readonly<Record<string, number>>; readonly cells: readonly { readonly cell: Cell; readonly weight: number }[] }
const KEPT = 256;
export class TailCells {
  private readonly kept = new Map<string, { cell: Cell; detail: TailDetail }>();
  constructor(readonly universeSeed: number, readonly wideM: Metres = 4) {}
  get size(): number { return this.kept.size; }

  changed(at: UnitVec3, radiusM: Metres, farthestM: Metres): void {
    for (const [key, { cell }] of this.kept) if (len(sub(middleOf(cell, this.wideM), [...at])) <= radiusM + farthestM) this.kept.delete(key);
  }

  at(world: SoundWorld, ear: UnitVec3, options: TailOptions = {}): CellsHeard {
    const place: Vector3 = [...ear], heard = cellsAround(ear, this.wideM).map(({ cell, weight }) => ({ cell, weight: weight * hears(world, place, middleOf(cell, this.wideM)) })).filter(c => c.weight > 1e-6);
    if (!heard.length) return this.alone(world, place, options);
    const details = heard.map(({ cell, weight }) => ({ cell, weight, detail: this.of(world, cell, options) })), hitsByStuff: Record<string, number> = {};
    for (const { detail } of details) for (const [what, many] of Object.entries(detail.hitsByStuff)) hitsByStuff[what] = (hitsByStuff[what] ?? 0) + many;
    return { tail: mixTails(details.map(({ detail, weight }) => ({ tail: detail.tail, weight }))), hitsByStuff, cells: heard };
  }

  private alone(world: SoundWorld, place: Vector3, options: TailOptions): CellsHeard {
    const fine = this.wideM / 16, cell = cellOf(place, fine), detail = traceTail(world, place, cellSeed(this.universeSeed, world.frame.id, cell, fine), options);
    return { tail: detail.tail, hitsByStuff: detail.hitsByStuff, cells: [] };
  }

  private of(world: SoundWorld, cell: Cell, options: TailOptions): TailDetail {
    const key = `${world.frame.id}|${cell.join()}`, had = this.kept.get(key), detail = had?.detail ?? traceTail(world, middleOf(cell, this.wideM), cellSeed(this.universeSeed, world.frame.id, cell, this.wideM), options);
    this.kept.delete(key);
    this.kept.set(key, { cell, detail });
    for (const [oldest] of this.kept) { if (this.kept.size <= KEPT) break; this.kept.delete(oldest); }
    return detail;
  }
}
