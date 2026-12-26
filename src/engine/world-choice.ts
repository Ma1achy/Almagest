import type { FlatScene } from './flat-scene';
import type { Cell, Choice, Eye, FrameReading, Limits, World } from './world-level';

interface Candidate { item: Cell; choice: Choice; order: number }

function near(a: Candidate, b: Candidate) {
  const x = a.choice, y = b.choice;
  return x.distanceM - y.distanceM || (x.address < y.address ? -1 : x.address > y.address ? 1 :
    x.level < y.level ? -1 : x.level > y.level ? 1 : 0);
}

function important(a: Candidate, b: Candidate) {
  return b.choice.errorPx - a.choice.errorPx || b.choice.radiusPx - a.choice.radiusPx || near(a, b);
}

function fault(reading: FrameReading, level: string, item: Cell, error: unknown) {
  reading.faults.push(level + ' ' + item.address + ' — ' + (error instanceof Error ? error.message : String(error)));
}

function pixels(lengthM: number, distanceM: number, eye: Eye) {
  return lengthM === 0 ? 0 : lengthM * eye.focalPx / distanceM;
}

export function ask(world: World, reading: FrameReading, cell: Cell, names: readonly string[]) {
  const { eye } = reading, found: Candidate[] = [];
  for (const level of names) {
    try {
      const source = world.levels[level];
      if (!source) throw Error('Register this level');
      for (const item of source.here(cell, eye)) {
        reading.asked++;
        try {
          const { radiusM, distanceM, errorM } = source.size(item, eye);
          if (!(distanceM >= 0 && radiusM >= 0 && errorM >= 0)) throw Error('Supply non-negative distances in metres');
          found.push({ item, order: reading.asked, choice: { level, address: item.address, distanceM,
            radiusPx: pixels(radiusM, distanceM, eye), errorPx: pixels(errorM, distanceM, eye) } });
        } catch (error) { fault(reading, level, item, error); }
      }
    } catch (error) { fault(reading, level, cell, error); }
  }
  return found;
}

export function choose(world: World, reading: FrameReading, roots: Candidate[], limits: Limits) {
  const chosen: Candidate[] = [];
  let pending = roots.sort(important);
  reading.over = Math.max(0, pending.length - limits.budget);
  pending.length -= reading.over;
  const opened = new Set<string>();
  while (pending.length) {
    const next: Candidate[] = [];
    let room = limits.budget - chosen.length - pending.length;
    for (const parent of pending) {
      const { item, choice: { level, errorPx } } = parent;
      if (errorPx > limits.errorPx) {
        try {
          const branches = world.levels[level]!.children(item, reading.eye);
          if (branches.length) {
            const key = level + '/' + item.address;
            if (opened.has(key)) throw Error('A child returned to its parent');
            opened.add(key);
            const children = ask(world, reading, item, branches);
            if (children.length && children.length <= room + 1) {
              room -= children.length - 1;
              for (const child of children) next.push(child);
              continue;
            }
            reading.over += children.length;
          }
        } catch (error) { fault(reading, level, item, error); }
      }
      chosen.push(parent);
    }
    pending = next.sort(important);
  }
  const rank = new Map(Object.keys(world.levels).map((name, i) => [name, i]));
  chosen.sort((a, b) => {
    const { level } = a.choice;
    return rank.get(level)! - rank.get(b.choice.level)! || (world.levels[level]!.steady ? a.order - b.order : near(a, b));
  });
  for (const { choice } of chosen) {
    reading.choices.push(choice);
    reading.chosen[choice.level] = (reading.chosen[choice.level] ?? 0) + 1;
  }
  return chosen;
}

export function make(world: World, reading: FrameReading, chosen: Candidate[], out: FlatScene) {
  out.clear();
  for (const { frame, cell } of world.spaces ?? []) out.space(frame, cell);
  const before = out.groups.map(() => 0);
  for (const { item, choice: { level, radiusPx, errorPx } } of chosen) {
    const spaces = out.spaces.length;
    for (let i = 0; i < before.length; i++) before[i] = out.groups[i]!.count;
    try {
      const late = world.levels[level]!.flat(item, reading.eye, out, radiusPx, errorPx);
      if (late) for (const name of late) reading.late.push(level + ' ' + name);
    } catch (error) {
      out.spaces.length = spaces;
      for (let i = 0; i < before.length; i++) out.groups[i]!.discardAfter(before[i]!);
      fault(reading, level, item, error);
    }
  }
}
