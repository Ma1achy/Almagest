import { broken, failed, succeeded, type Result } from '../../core/result';
import type { OldSky } from '../flora/sites/places';
import list from './kept.json';
import type { Maker } from './makers';

export interface Kept {   at: [face: number, u: number, v: number]; level: number; eye: [number, number, number]; look: [number, number, number]; fov: number;   sky?: OldSky }
export function spotOf(id: string): Pick<Kept, 'at' | 'level'> | undefined { const k = (list as unknown as Readonly<Record<string, Kept>>)[id]; return k && { at: k.at, level: k.level }; }
export function keptOf(id: string): Result<Kept, { kind: 'ground-record'; id: string }> {
  const kept = Object.hasOwn(list, id) && (list as unknown as Readonly<Record<string, Kept>>)[id];
  return kept ? succeeded(kept) : failed({ kind: 'ground-record', id });
}
export function recordedPlace(maker: Maker): Kept {
  const record = keptOf(maker);
  return record.ok ? record.value : broken(`No ground record for '${record.error.id}'`);
}
