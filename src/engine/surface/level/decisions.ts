import type { LevelChoice } from '../../level/choose';
import type { Entry } from '../../things/items';
import type { Draw } from '../draw';
import type { SurfaceError } from '../../../makers/records/things';

export interface Decision {
  level: number;
  levels: number;
  why: 'distance' | 'budget' | 'waiting' | 'hysteresis' | 'near';
  errorPx: number;
  triangles: number;
  bytes: number;
  measured?: SurfaceError;
}

const last = new WeakMap<Entry, Map<number, number>>();
export function previous(entry: Entry, first: number) {
  return last.get(entry)?.get(first) ?? -1;
}
export function remember(draws: readonly Draw[]) {
  const seen = new Set<Entry>();
  for (const d of draws) {
    const entry = d.seen.entry;
    if (!entry.kind.detailScale) continue;
    if (!seen.has(entry)) { last.set(entry, new Map()); seen.add(entry); }
    const levels = last.get(entry)!;
    levels.set(-1, Math.max(levels.get(-1) ?? 0, d.level));
    for (let i = 0; i < d.count; i++) levels.set(d.region ?? d.first + i, d.level);
  }
}

export function decision(d: Draw, off: LevelChoice, why: Decision['why'], lengthM: number, corners: number): Decision {
  const m = d.made, levels = d.seen.entry.kind.levels.length;
  return {
    level: d.level, levels, why, errorPx: lengthM * (off.pxPerM ?? 1 / off.lengthM),
    triangles: corners / 3, bytes: m ? 4 * (m.index + m.words) : 0,
    ...(m?.error && { measured: m.error }),
  };
}
