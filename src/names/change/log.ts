import { compactChange, soundChange, isTile, type ChangeItem } from './record';
import { deserializeGroundTile, serializeGroundTile, type SerializedGroundTile } from '../place/ground-tile';

export interface KeyedChange { key: string; before?: ChangeItem; after?: ChangeItem }
export interface Step { id: string; ops: KeyedChange[] }
export type LogEntry = { k: 'do' | 'more'; step: Step } | { k: 'undo' | 'redo'; id: string; step: Step };
export interface Snapshot { v: 1; world: number; items: ChangeItem[]; undo: Step[]; redo: Step[] }
export interface ChangeLog { append(entry: LogEntry): void }

type Written = ChangeItem | SerializedGroundTile;
export const writeItem = (x: ChangeItem): Written => isTile(x) ? serializeGroundTile(x) : compactChange(x);
export function readItem(x: unknown): ChangeItem | undefined {
  if (!x || typeof x !== 'object') return undefined;
  if ('data' in x) return deserializeGroundTile(x) ?? undefined;
  return soundChange(x) ? x : undefined;
}
const writeStep = (s: Step) => ({ id: s.id, ops: s.ops.map(o => ({ key: o.key, ...o.before ? { before: writeItem(o.before) } : {}, ...o.after ? { after: writeItem(o.after) } : {} })) });
function readStep(x: unknown): Step | undefined {
  const s = x as { id?: unknown; ops?: unknown } | null;
  if (!s || typeof s.id !== 'string' || !Array.isArray(s.ops)) return undefined;
  const ops: KeyedChange[] = [];
  for (const raw of s.ops as { key?: unknown; before?: unknown; after?: unknown }[]) {
    const before = readItem(raw?.before), after = readItem(raw?.after);
    if (typeof raw?.key !== 'string' || raw.before !== undefined && !before || raw.after !== undefined && !after) return undefined;
    ops.push({ key: raw.key, ...before ? { before } : {}, ...after ? { after } : {} });
  }
  return { id: s.id, ops };
}
export function writeEntry(e: LogEntry): unknown { return { ...e, step: writeStep(e.step) }; }
export function readEntry(x: unknown): LogEntry | undefined {
  const e = x as { k?: unknown; id?: unknown; step?: unknown } | null;
  const step = readStep(e?.step);
  if (!step) return undefined;
  if (e!.k === 'do' || e!.k === 'more') return { k: e!.k, step };
  return (e!.k === 'undo' || e!.k === 'redo') && typeof e!.id === 'string' ? { k: e!.k, id: e!.id, step } : undefined;
}
export function writeSnapshot(s: Snapshot): unknown { return { v: 1, world: s.world, items: s.items.map(writeItem), undo: s.undo.map(writeStep), redo: s.redo.map(writeStep) }; }
export function readSnapshot(x: unknown): { snapshot: Snapshot; lost: number } | undefined {
  const s = x as { v?: unknown; world?: unknown; items?: unknown; undo?: unknown; redo?: unknown } | null;
  if (s?.v !== 1 || typeof s.world !== 'number' || !Array.isArray(s.items) || !Array.isArray(s.undo) || !Array.isArray(s.redo)) return undefined;
  let lost = 0;
  const keep = <T>(a: unknown[], read: (x: unknown) => T | undefined) => a.flatMap(v => { const r = read(v); if (r === undefined) { lost++; return []; } return [r]; });
  return { snapshot: { v: 1, world: s.world, items: keep(s.items, readItem), undo: keep(s.undo, readStep), redo: keep(s.redo, readStep) }, lost };
}
