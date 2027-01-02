import { piecePart } from '../../../core/tape/pieces';
import { profileMs } from '../../../core/tape/profile';
import type { FlatScene } from '../debug-picture/scene';
import type { Cell, Eye, FrameReading, Limits, World } from './world';
import type { LevelPassing, Passed } from './passing';
import type { Shows } from '../../run/level/comings';

interface SlottedCell extends Cell {
  readonly slot?: number;
}

class ChoicePool {
  busy = false;
  private cap = 16384;
  items: Cell[] = new Array(16384);
  levels: string[] = new Array(16384);
  levelRank = new Int32Array(16384);
  levelSteady = new Uint8Array(16384);
  distanceM = new Float64Array(16384);
  radiusPx = new Float64Array(16384);
  errorPx = new Float64Array(16384);
  chosenMask = new Uint8Array(16384);
  pendingBuf = new Int32Array(16384);
  nextBuf = new Int32Array(16384);
  chosenBuf = new Int32Array(16384);
  openedSlots = new Int32Array(65536);
  private slotStampBase = 0;
  spentMs = new Float64Array(32);
  rankByLevel = new Map<string, number>();
  steadyByRank: Uint8Array = new Uint8Array(16);
  levelCount = 0;
  count = 0;

  begin(world: World) {
    this.busy = true;
    this.count = 0;
    this.rankByLevel.clear();
    const names = Object.keys(world.levels);
    names.sort((a, b) => Number(!!world.levels[a]!.gathersStanding) - Number(!!world.levels[b]!.gathersStanding));
    this.levelCount = names.length;
    if (this.steadyByRank.length < names.length) this.steadyByRank = new Uint8Array(names.length);
    for (let i = 0; i < names.length; i++) {
      const name = names[i]!;
      this.rankByLevel.set(name, i);
      this.steadyByRank[i] = world.levels[name]!.steady ? 1 : 0;
    }
    if (this.spentMs.length < 2 * names.length) this.spentMs = new Float64Array(2 * names.length);
    else this.spentMs.fill(0);
    if (this.slotStampBase > 0x7000000) {
      this.openedSlots.fill(0);
      this.slotStampBase = 0;
    }
    this.slotStampBase += names.length + 1;
  }

  markOpenedSlot(slot: number, rank: number): boolean {
    if (slot >= this.openedSlots.length) {
      let next = this.openedSlots.length;
      while (next <= slot) next *= 2;
      const grown = new Int32Array(next);
      grown.set(this.openedSlots);
      this.openedSlots = grown;
    }
    const tag = this.slotStampBase + rank;
    if (this.openedSlots[slot] === tag) return false;
    this.openedSlots[slot] = tag;
    return true;
  }

  add(item: Cell, level: string, rank: number, steady: number, distanceM: number, radiusPx: number, errorPx: number) {
    const id = this.count++;
    if (id >= this.cap) this.grow();
    this.items[id] = item;
    this.levels[id] = level;
    this.levelRank[id] = rank;
    this.levelSteady[id] = steady;
    this.distanceM[id] = distanceM;
    this.radiusPx[id] = radiusPx;
    this.errorPx[id] = errorPx;
    this.chosenMask[id] = 0;
    return id;
  }

  private grow() {
    const next = this.cap * 2;
    this.items.length = next;
    this.levels.length = next;
    const growI32 = (old: Int32Array) => { const a = new Int32Array(next); a.set(old); return a; };
    const growU8 = (old: Uint8Array) => { const a = new Uint8Array(next); a.set(old); return a; };
    const growF64 = (old: Float64Array) => { const a = new Float64Array(next); a.set(old); return a; };
    this.levelRank = growI32(this.levelRank);
    this.levelSteady = growU8(this.levelSteady);
    this.distanceM = growF64(this.distanceM);
    this.radiusPx = growF64(this.radiusPx);
    this.errorPx = growF64(this.errorPx);
    this.chosenMask = growU8(this.chosenMask);
    this.pendingBuf = growI32(this.pendingBuf);
    this.nextBuf = growI32(this.nextBuf);
    this.chosenBuf = growI32(this.chosenBuf);
    this.cap = next;
  }

  release() {
    for (let i = 0; i < this.count; i++) this.items[i] = undefined!;
    this.count = 0;
    this.busy = false;
  }
}

const sharedPool = new ChoicePool();

interface PoolSlice {
  pool: ChoicePool;
  start: number;
  end: number;
}

function nearId(pool: ChoicePool, a: number, b: number) {
  const d = pool.distanceM[a]! - pool.distanceM[b]!;
  if (d !== 0) return d;
  const addrA = pool.items[a]!.address, addrB = pool.items[b]!.address;
  if (addrA !== addrB) return addrA < addrB ? -1 : 1;
  const levA = pool.levels[a]!, levB = pool.levels[b]!;
  return levA < levB ? -1 : levA > levB ? 1 : 0;
}

function importantId(pool: ChoicePool, a: number, b: number) {
  const errorA = pool.errorPx[a]!, errorB = pool.errorPx[b]!;
  if (errorA !== errorB) return errorB > errorA ? 1 : -1;
  const radiusA = pool.radiusPx[a]!, radiusB = pool.radiusPx[b]!;
  if (radiusA !== radiusB) return radiusB > radiusA ? 1 : -1;
  return nearId(pool, a, b);
}

function sortIds(ids: Int32Array, lo: number, hi: number, cmp: (a: number, b: number) => number) {
  while (hi - lo > 16) {
    const mid = (lo + hi) >> 1;
    const pivot = ids[mid]!;
    let i = lo, j = hi;
    while (i <= j) {
      while (cmp(ids[i]!, pivot) < 0) i++;
      while (cmp(ids[j]!, pivot) > 0) j--;
      if (i <= j) {
        const tmp = ids[i]!;
        ids[i] = ids[j]!;
        ids[j] = tmp;
        i++;
        j--;
      }
    }
    if (j - lo < hi - i) {
      if (lo < j) sortIds(ids, lo, j, cmp);
      lo = i;
    } else {
      if (i < hi) sortIds(ids, i, hi, cmp);
      hi = j;
    }
  }
  for (let i = lo + 1; i <= hi; i++) {
    const key = ids[i]!;
    let j = i - 1;
    while (j >= lo && cmp(ids[j]!, key) > 0) {
      ids[j + 1] = ids[j]!;
      j--;
    }
    ids[j + 1] = key;
  }
}

function fault(reading: FrameReading, level: string, item: Cell, error: unknown) {
  reading.faults.push(level + ' ' + item.address + ' — ' + (error instanceof Error ? error.message : String(error)));
}

// source: OURS, half of a picture at 60 a second; a piece of the worker of the pictures that takes longer holds them up
export const PIECE_MS = 8;
export function pieceTold(reading: FrameReading, what: string, fromMs: number) {
  const ms = profileMs() - fromMs;
  piecePart(what, ms);
  if (ms > PIECE_MS) (reading.long ??= []).push({ what, ms });
}

function pixels(lengthM: number, distanceM: number, eye: Eye) {
  return lengthM === 0 ? 0 : lengthM * eye.focalPx / distanceM;
}

function askInto(pool: ChoicePool, world: World, reading: FrameReading, cell: Cell, names: readonly string[]) {
  const { eye } = reading;
  for (let n = 0; n < names.length; n++) {
    const level = names[n]!;
    if (world.without?.includes(level)) continue;
    try {
      const source = world.levels[level];
      if (!source) { fault(reading, level, cell, 'Register this level'); continue; }
      const rank = pool.rankByLevel.get(level) ?? 0;
      const steady = pool.steadyByRank[rank]!;
      // source: OURS, the clock is read for what stands once in a picture, as a world or its ground does, and not for each of thousands of cells
      const fromMs = steady ? profileMs() : 0, items = source.here(cell, eye);
      for (const item of items) {
        reading.asked++;
        try {
          const { radiusM, distanceM, errorM } = source.size(item, eye);
          if (!(distanceM >= 0 && radiusM >= 0 && errorM >= 0)) {
            fault(reading, level, item, 'Supply non-negative distances in metres');
            continue;
          }
          pool.add(item, level, rank, steady, distanceM, pixels(radiusM, distanceM, eye), pixels(errorM, distanceM, eye));
        } catch (error) { fault(reading, level, item, error); }
      }
      if (steady) pool.spentMs[2 * rank]! += profileMs() - fromMs;
    } catch (error) { fault(reading, level, cell, error); }
  }
}

export function ask(world: World, reading: FrameReading, cell: Cell, names: readonly string[]): PoolSlice {
  const pool = sharedPool.busy ? new ChoicePool() : sharedPool;
  pool.begin(world);
  askInto(pool, world, reading, cell, names);
  return { pool, start: 0, end: pool.count };
}

export function levelReached(reading: Pick<FrameReading, 'chosen' | 'reached'> | undefined, level: string): boolean {
  if (!reading) return false;
  return ((reading.reached ?? reading.chosen)[level] ?? 0) > 0;
}

export function choose(world: World, reading: FrameReading, roots: PoolSlice, limits: Limits): PoolSlice {
  const { pool } = roots, errorLimit = limits.errorPx, rootCount = roots.end - roots.start;
  const mayOpen = (id: number) => pool.errorPx[id]! > errorLimit ||
    !!world.levels[pool.levels[id]!]!.attached && !pool.items[id]!.standIn && pool.radiusPx[id]! > errorLimit;
  const reached = reading.reached ?? (reading.reached = {});
  let chosenLen = 0, pendingLen = 0;
  const choosing = (id: number) => { pool.chosenMask[id] = 1; pool.chosenBuf[chosenLen++] = id; };
  reading.over = Math.max(0, rootCount - limits.budget);
  for (let id = roots.start; id < roots.end; id++) {
    if (reading.over || mayOpen(id)) pool.pendingBuf[pendingLen++] = id;
    else choosing(id);
  }
  if (pendingLen > 1) sortIds(pool.pendingBuf, 0, pendingLen - 1, (a, b) => importantId(pool, a, b));
  pendingLen -= reading.over;

  let openedStrings: Map<string, Set<string>> | undefined;

  while (pendingLen > 0) {
    let nextLen = 0;
    let room = limits.budget - chosenLen - pendingLen;
    for (let p = 0; p < pendingLen; p++) {
      const parentId = pool.pendingBuf[p]!;
      const item = pool.items[parentId]!;
      const level = pool.levels[parentId]!;
      const source = world.levels[level]!;
      const refine = pool.errorPx[parentId]! > errorLimit;
      const attach = source.attached && !item.standIn && pool.radiusPx[parentId]! > errorLimit;
      if (refine || attach) {
        try {
          const branches = refine && source.children(item, reading.eye);
          const attached = attach && source.attached!(item, reading.eye);
          if (branches && branches.length || attached && attached.length) {
            const slot = (item as SlottedCell).slot;
            let repeated: boolean;
            if (slot !== undefined && slot >= 0) {
              repeated = !pool.markOpenedSlot(slot, pool.levelRank[parentId]!);
            } else {
              openedStrings ??= new Map();
              let set = openedStrings.get(level);
              if (!set) openedStrings.set(level, set = new Set());
              repeated = set.has(item.address);
              set.add(item.address);
            }
            let childStart = pool.count;
            if (repeated) fault(reading, level, item, 'A child returned to its parent');
            else if (branches) askInto(pool, world, reading, item, branches);
            const native = pool.count - childStart;
            const replace = native > 0 && native <= room + 1;
            if (!replace) {
              reading.over += native;
              childStart = pool.count;
            } else room -= native - 1;
            let childEnd = pool.count;
            if (!repeated && attached) {
              const start = pool.count;
              askInto(pool, world, reading, item, attached);
              const count = pool.count - start;
              if (count <= room) {
                childEnd = pool.count;
                room -= count;
              } else reading.over += count;
            }
            for (let id = childStart; id < childEnd; id++) {
              if (mayOpen(id)) pool.nextBuf[nextLen++] = id;
              else choosing(id);
            }
            if (replace) {
              reached[level] = (reached[level] ?? 0) + 1;
              continue;
            }
          }
        } catch (error) { fault(reading, level, item, error); }
      }
      choosing(parentId);
    }
    if (nextLen > 1) sortIds(pool.nextBuf, 0, nextLen - 1, (a, b) => importantId(pool, a, b));
    const swap = pool.pendingBuf;
    pool.pendingBuf = pool.nextBuf;
    pool.nextBuf = swap;
    pendingLen = nextLen;
  }

  const chosenIds = pool.chosenBuf;
  if (chosenLen > 0) {
    const starts = new Int32Array(pool.levelCount + 1);
    for (let i = 0; i < chosenLen; i++) starts[pool.levelRank[chosenIds[i]!]! + 1]!++;
    for (let rank = 0; rank < pool.levelCount; rank++) starts[rank + 1]! += starts[rank]!;
    const next = starts.slice();
    for (let id = 0; id < pool.count; id++) if (pool.chosenMask[id]) chosenIds[next[pool.levelRank[id]!]!++] = id;
    for (let rank = 0; rank < pool.levelCount; rank++) {
      const from = starts[rank]!, to = starts[rank + 1]!;
      if (to === from) continue;
      const name = pool.levels[chosenIds[from]!]!, source = world.levels[name]!;
      reading.chosen[name] = to - from;
      reached[name] = (reached[name] ?? 0) + to - from;
      if (!pool.steadyByRank[rank]) sortIds(chosenIds, from, to - 1, (a, b) => nearId(pool, a, b));
      if (source.keep && !reading.over) {
        try { source.keep(Array.from(chosenIds.subarray(from, to), id => pool.items[id]!), reading.eye); } catch (error) { fault(reading, name, pool.items[chosenIds[from]!]!, error); }
      }
    }
    const { choices } = reading;
    for (let i = 0; i < chosenLen; i++) {
      const id = chosenIds[i]!;
      choices.push({
        level: pool.levels[id]!,
        address: pool.items[id]!.address,
        distanceM: pool.distanceM[id]!,
        radiusPx: pool.radiusPx[id]!,
        errorPx: pool.errorPx[id]!,
      });
    }
  }
  return { pool, start: 0, end: chosenLen };
}

export function make(world: World, reading: FrameReading, chosen: PoolSlice, out: FlatScene) {
  const { pool, end } = chosen;
  try {
    out.clear();
    for (const { frame, cell } of world.spaces ?? []) out.space(frame, cell);
    const groups = out.groups, marks = out.markCollection;
    const before = new Int32Array(groups.length);
    const chosenIds = pool.chosenBuf;
    const draw = ({ level, item, radiusPx, errorPx }: Passed, shows?: Shows) => {
      const spaces = out.spaces.length, spectra = out.spectra.count;
      for (let i = 0; i < groups.length; i++) before[i] = groups[i]!.count;
      if (marks) out.markLayers = marks.layersAt(level);
      try {
        const late = world.levels[level]!.flat(item, reading.eye, out, radiusPx, errorPx);
        if (late) for (const name of late) reading.late.push(level + ' ' + name);
        if (shows) out.pass(before, shows);
      } catch (error) {
        out.spaces.length = spaces;
        out.spectra.discardAfter(spectra);
        for (let i = 0; i < groups.length; i++) groups[i]!.discardAfter(before[i]!);
        fault(reading, level, item, error);
      }
      if (marks?.rows.length) marks.keep(level, before, groups.map(rows => rows.count));
      if (reading.made) {
        let page;
        try { page = item.picturePage?.(); } catch (error) { fault(reading, level, item, error); }
        reading.made.push({ level, address: item.pictureKey ?? item.address, ends: groups.map(rows => rows.count),
          ...item.picturePage && (page ? { page } : { pendingGround: true }), ...item.bare && { bare: item.bare } });
      }
    };
    const passing = new Map<LevelPassing, Map<string, Passed>>();
    const { eye } = reading, clock = eye.passing;
    if (clock) for (const { passes } of Object.values(world.levels)) if (passes) passing.set(passes, new Map());
    for (let c = 0; c < end; c++) {
      const id = chosenIds[c]!, level = pool.levels[id]!, item = pool.items[id]!, one: Passed = { level, item, radiusPx: pool.radiusPx[id]!, errorPx: pool.errorPx[id]! };
      const { passes } = world.levels[level]!, held = passes && passing.get(passes);
      if (held) held.set(level + ' ' + (item.passKey ?? item.address), one);
      else draw(one);
    }
    if (clock) for (const [passes, chosenNow] of passing) {
      for (const [one, shows] of passes.pass(chosenNow, { ...eye, passing: clock })) if (world.levels[one.level]) draw(one, shows);
      if (passes.moving) reading.late.push('levels that pass');
    }
    for (const [level, rank] of pool.rankByLevel) for (const [k, does] of (['asks', 'draws'] as const).entries()) {
      const ms = pool.spentMs[2 * rank + k]!;
      if (ms > PIECE_MS) (reading.long ??= []).push({ what: level + ' ' + does, ms });
    }
  } finally {
    pool.release();
  }
}
