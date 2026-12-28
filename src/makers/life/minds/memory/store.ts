import { attempt, failed, succeeded, type Result } from '../../../../core/result';
import { moment, read, steps, written, type Moment } from '../../../../universe/time/clock';
import type { Vec2M } from '../math';

export type MindChange =
  | {
      readonly id: string;
      readonly kind: 'block';
      readonly at: Moment;
      readonly placeM: Vec2M;
      readonly radiusM: number;
      readonly label?: string;
    }
  | {
      readonly id: string;
      readonly kind: 'lure';
      readonly at: Moment;
      readonly placeM: Vec2M;
      readonly radiusM: number;
      readonly yieldBoost: number;
      readonly label?: string;
    }
  | {
      readonly id: string;
      readonly kind: 'shelter';
      readonly at: Moment;
      readonly placeM: Vec2M;
      readonly radiusM: number;
      readonly label?: string;
    }
  | {
      readonly id: string;
      readonly kind: 'market';
      readonly at: Moment;
      readonly placeM: Vec2M;
      readonly radiusM: number;
      readonly goods?: readonly string[];
      readonly label?: string;
    }
  | {
      readonly id: string;
      readonly kind: 'scare';
      readonly at: Moment;
      readonly durationS: number;
      readonly placeM: Vec2M;
      readonly radiusM: number;
      readonly label?: string;
    }
  | {
      readonly id: string;
      readonly kind: 'remove';
      readonly at: Moment;
      readonly beingKey: string;
      readonly label?: string;
    };

interface SerializedMindChange {
  readonly id: string;
  readonly kind: MindChange['kind'];
  readonly at: string;
  readonly placeM?: readonly [number, number];
  readonly radiusM?: number;
  readonly yieldBoost?: number;
  readonly goods?: readonly string[];
  readonly durationS?: number;
  readonly beingKey?: string;
  readonly label?: string;
}

export function serializeMindChanges(changes: readonly MindChange[]): string {
  const rows: SerializedMindChange[] = changes.map(change => {
    const base = { id: change.id, kind: change.kind, at: written(change.at), ...(change.label ? { label: change.label } : {}) };
    switch (change.kind) {
      case 'block':
      case 'shelter':
        return { ...base, placeM: change.placeM, radiusM: change.radiusM };
      case 'lure':
        return { ...base, placeM: change.placeM, radiusM: change.radiusM, yieldBoost: change.yieldBoost };
      case 'market':
        return { ...base, placeM: change.placeM, radiusM: change.radiusM, ...(change.goods ? { goods: change.goods } : {}) };
      case 'scare':
        return { ...base, placeM: change.placeM, radiusM: change.radiusM, durationS: change.durationS };
      case 'remove':
        return { ...base, beingKey: change.beingKey };
    }
  });
  return JSON.stringify(rows);
}

export type SavedFault = { kind: 'unreadable'; why: string };
export function deserializeMindChanges(text: string): Result<MindChange[], SavedFault> {
  const parsed = attempt((): unknown => JSON.parse(text), (cause): SavedFault => ({ kind: 'unreadable', why: String(cause) }));
  if (!parsed.ok) return parsed;
  if (!Array.isArray(parsed.value)) return failed({ kind: 'unreadable', why: 'Expected a list of changes' });
  const changes: MindChange[] = [];
  for (const row of parsed.value) {
    const change = changeOf(row);
    if (!change.ok) return change;
    changes.push(change.value);
  }
  return succeeded(changes);
}

function changeOf(row: SerializedMindChange): Result<MindChange, SavedFault> {
  if (!row || typeof row.id !== 'string') return failed({ kind: 'unreadable', why: 'A change needs an identifier' });
  const time = read(row.at);
  if (!time.ok) return failed({ kind: 'unreadable', why: row.id + ': ' + time.error.message });
  const base = { id: row.id, at: time.value, ...row.label && { label: row.label } };
  const missing = (name: string): Result<never, SavedFault> => failed({ kind: 'unreadable', why: row.id + ' needs ' + name });
  if (row.kind === 'remove') return typeof row.beingKey === 'string' ? succeeded({ ...base, kind: row.kind, beingKey: row.beingKey }) : missing('a being');
  if (!Array.isArray(row.placeM) || row.placeM.length !== 2 || !row.placeM.every(Number.isFinite)) return missing('a place');
  if (typeof row.radiusM !== 'number' || !Number.isFinite(row.radiusM)) return missing('a radius');
  const spot = { ...base, placeM: row.placeM, radiusM: row.radiusM };
  switch (row.kind) {
    case 'block': case 'shelter': return succeeded({ ...spot, kind: row.kind });
    case 'lure': return typeof row.yieldBoost === 'number' ? succeeded({ ...spot, kind: row.kind, yieldBoost: row.yieldBoost }) : missing('a boost');
    case 'market': return succeeded({ ...spot, kind: row.kind, ...row.goods && { goods: row.goods } });
    case 'scare': return typeof row.durationS === 'number' ? succeeded({ ...spot, kind: row.kind, durationS: row.durationS }) : missing('a duration');
    default: return missing('a known kind');
  }
}

function compareChanges(a: MindChange, b: MindChange): number {
  if (a.at !== b.at) return a.at < b.at ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export class MindChangeStore {
  private entries: MindChange[] = [];
  private revisionNumber = 0;

  constructor(initial: readonly MindChange[] = []) {
    this.entries = initial.map(c => ({ ...c, at: moment(c.at) })).sort(compareChanges);
  }

  get revision(): number {
    return this.revisionNumber;
  }

  all(): readonly MindChange[] {
    return this.entries;
  }

  activeAt(time: Moment): MindChange[] {
    const out: MindChange[] = [];
    for (const entry of this.entries) {
      if (entry.at > time) break;
      if (entry.kind === 'scare') {
        const end = entry.at + steps(entry.durationS);
        if (time > end) continue;
      }
      out.push(entry);
    }
    return out;
  }

  firstRemoval(beingKey: string): Moment | null {
    for (const entry of this.entries) {
      if (entry.kind === 'remove' && entry.beingKey === beingKey) return entry.at;
    }
    return null;
  }

  record(change: MindChange): void {
    const normalized = { ...change, at: moment(change.at) };
    const existingIndex = this.entries.findIndex(item => item.id === normalized.id);
    if (existingIndex >= 0) {
      this.entries.splice(existingIndex, 1);
    }
    this.entries.push(normalized);
    this.entries.sort(compareChanges);
    this.revisionNumber++;
  }

  toJSON(): string {
    return serializeMindChanges(this.entries);
  }
}
