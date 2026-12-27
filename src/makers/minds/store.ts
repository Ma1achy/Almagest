import { attempt, broken, unhandled, type Result } from '../../core/result';
import { moment, read, steps, written, type Moment } from '../../universe/time/clock';
import type { Vec2M } from './math';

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
export const deserializeMindChanges = (text: string): Result<MindChange[], SavedFault> =>
  attempt(() => (JSON.parse(text) as SerializedMindChange[]).map(changeOf), thrown => ({ kind: 'unreadable', why: String(thrown) }));

const needed = <T>(value: T | undefined, name: string): T => value ?? broken(`a saved change has its ${name}`);

function changeOf(row: SerializedMindChange): MindChange {
    const at = read(row.at), label = row.label ? { label: row.label } : {};
    const spot = () => ({ id: row.id, at, placeM: needed(row.placeM, 'place'), radiusM: needed(row.radiusM, 'radius'), ...label });
    switch (row.kind) {
      case 'block': return { ...spot(), kind: 'block' };
      case 'lure': return { ...spot(), kind: 'lure', yieldBoost: needed(row.yieldBoost, 'boost') };
      case 'shelter': return { ...spot(), kind: 'shelter' };
      case 'market': return { ...spot(), kind: 'market', ...row.goods && { goods: row.goods } };
      case 'scare': return { ...spot(), kind: 'scare', durationS: needed(row.durationS, 'duration') };
      case 'remove': return { id: row.id, kind: 'remove', at, beingKey: needed(row.beingKey, 'being'), ...label };
      default: return unhandled(row.kind);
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
