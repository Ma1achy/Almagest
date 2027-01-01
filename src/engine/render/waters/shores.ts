import { heard } from '../../../core/workers/spawn';
import { BoundedMap } from '../../../core/memory/cache';
import { len, scale } from '../../../core/math/vec';
import { shoreTile, SHORE_HALF_M, SHORE_NODES } from '../../../makers/land/waters/shore/frame';
import { shoreBeat, SHORE_SEED } from '../../../makers/land/waters/shore/beat';
import type { Waters } from '../../../makers/land/waters/gives';
import { knownWaves, type KnownWaves } from '../../../makers/land/waters/shore/known';
import type { ShoreMap } from '../../../makers/land/waters/shore/solve';
import type { Answer } from '../../../universe/address/faces';
import type { TileAt } from '../../../universe/address/place-key';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import { answerWords } from '../../simulate/settlements/face-fault';
import type { WaterCorner } from './tile';
import type { FlatScene } from '../debug-picture/scene';

// source: OURS, four squares of two megabytes each; a breaker of a metre a kilometre away is less than a pixel high
export const SHORES = 4;
const SEEN_M = 1000;
// source: near.wgsl SHORE_HEAD, eight rows, the last of them for the known waves
export const SHORE_HEAD_FLOATS = 32, SHORE_KNOWN = 28;
// source: OURS, seconds for the foam that drifts before they begin anew, a little over an hour
const SECONDS = 4096;

export const shoreKey = (frame: number, slot: number) => 'waters/shore/' + frame + '/' + slot;
export const shoreWavesKey = (frame: number, slot: number) => 'waters/shore-waves/' + frame + '/' + slot;
export const shoresKey = (frame: number) => 'waters/shores/' + frame;
export const SURF_KEY = 'waters/surf-tiles';

const nameOf = (body: string, { face, level, i, j }: TileAt) => [body, face, level, i, j].join('/');
interface Square { map?: ShoreMap; sea?: Answer<WaterCorner>; from?: Waters; asking: boolean }
interface Wanted { readonly name: string; readonly distanceM: number }

export class Shores {
  private readonly squares = new BoundedMap<string, Square>(32);
  private readonly wanted = new Map<number, Map<string, Wanted>>();
  private told = 0;
  private readonly slots = new Map<string, { map: ShoreMap; revision: number; known?: KnownWaves; told?: number }>();
  readonly faults = new Set<string>();
  asking = 0;
  constructor(private readonly wake: () => void) {}

  get wants() { return this.wanted.size > 0; }
  begin() { this.wanted.clear(); this.faults.clear(); this.asking = 0; }

  want(space: number, body: string, tile: TileAt, radiusM: number, distanceM: number, waters: Waters) {
    const own = distanceM < SEEN_M ? shoreTile(tile, radiusM) : undefined;
    if (!own || !waters.shoreAt) return;
    const name = nameOf(body, own), square = this.squares.getOrMake(name, (): Square => ({ asking: false }));
    if (square.from !== waters && !square.asking) {
      square.asking = true;
      square.from = waters;
      heard(waters.shoreAt(own).then((answer: Answer<ShoreMap | undefined>) => {
        square.asking = false;
        if (answer.ok) { square.map = answer.value; square.sea = undefined; } else this.faults.add(name + ' ' + answerWords(answer.error));
        this.wake();
      }), 'The shore ' + name);
    }
    if (square.asking && !square.map) this.asking++;
    const all = this.wanted.get(space) ?? new Map<string, Wanted>();
    this.wanted.set(space, all);
    if (!((all.get(name)?.distanceM ?? Infinity) <= distanceM)) all.set(name, { name, distanceM });
  }

  standing(body: string, tile: TileAt, radiusM: number, seaOf: (map: ShoreMap) => Answer<WaterCorner>): { readonly map: ShoreMap; readonly sea: WaterCorner } | undefined {
    const own = shoreTile(tile, radiusM), square = own && this.squares.get(nameOf(body, own));
    if (!square?.map) return undefined;
    square.sea ??= seaOf(square.map);
    if (!square.sea.ok) { this.faults.add(answerWords(square.sea.error)); return undefined; }
    return { map: square.map, sea: square.sea.value };
  }

  // source: OURS, no surf is laid before its tiles are there, and until then the sea runs up to its shore as it does far off
  lay(out: FlatScene, now: Moment, gravityMS2: number, tiles: Float32Array | undefined) {
    if (!tiles) return;
    out.volumes.hold({ key: SURF_KEY, revision: 1, data: tiles });
    for (const [space, wanted] of this.wanted) {
      const maps = [...wanted.values()].sort((a, b) => a.distanceM - b.distanceM).flatMap(({ name }) => this.squares.get(name)?.map ?? []).slice(0, SHORES);
      if (!maps.length) continue;
      const head = new Float32Array(SHORE_HEAD_FLOATS * maps.length), free = new Set(Array.from({ length: SHORES }, (_, i) => i));
      for (const i of [...free]) if (maps.includes(this.slots.get(shoreKey(space, i))?.map as ShoreMap)) free.delete(i);
      maps.forEach((map, n) => {
        let slot = Array.from({ length: SHORES }, (_, i) => i).find(i => this.slots.get(shoreKey(space, i))?.map === map);
        if (slot === undefined) {
          slot = [...free][0]!;
          free.delete(slot);
          const last = this.slots.get(shoreKey(space, slot));
          this.slots.set(shoreKey(space, slot), { map, revision: (last?.revision ?? 0) + 1, told: last?.told });
        }
        const key = shoreKey(space, slot), { frame, periodS, heightM, way, levelM, windOutMS, figureRiseM = 0 } = map;
        out.volumes.hold({ key, revision: this.slots.get(key)!.revision, data: map.rows });
        const middleM = scale(frame.middle, map.radiusM + figureRiseM + levelM), high = middleM.map(Math.fround), beat = shoreBeat(map, now);
        const held = this.slots.get(key)!;
        if (held.known?.wave !== beat.wave) {
          held.known = knownWaves(map, SHORE_SEED, beat.wave, held.known);
          held.told = (held.told ?? 0) + 1;
        }
        const known = held.known;
        out.volumes.hold({ key: shoreWavesKey(space, slot), revision: held.told!, data: known.data });
        head.set([...high, slot, ...middleM.map((x, i) => x - high[i]!), SHORE_HALF_M, ...frame.out, heightM, ...frame.along, periodS, ...way, gravityMS2, SHORE_SEED,
          beat.share, beat.wave, SECONDS * phase(now, rate(SECONDS)), SHORE_NODES, ...frame.atM, len(middleM), windOutMS, slot, known.firstKnot, known.waves, 0], SHORE_HEAD_FLOATS * n);
      });
      out.volumes.hold({ key: shoresKey(space), revision: ++this.told, data: head });
    }
  }
}
