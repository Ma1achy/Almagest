import { broken, failed, succeeded, type Result } from '../../../core/result';
import type { OldSky } from '../../life/flora/sites/places';
import list from './kept.json';
import type { Maker } from './makers';

export interface Spot {
  at: [face: number, u: number, v: number];
  level: number;
}
export interface Kept extends Spot {
  eye: [number, number, number];
  look: [number, number, number];
  fov: number;
  sky?: OldSky;
}

const places = list as Readonly<Record<string, Readonly<Record<string, unknown>>>>;

function triple(id: string, name: string): [number, number, number] {
  const raw = places[id]![name];
  if (!Array.isArray(raw) || raw.length !== 3 || !raw.every(Number.isFinite)) return broken(`The kept place '${id}' has no proper '${name}'`);
  return [raw[0], raw[1], raw[2]];
}
function number(id: string, name: string): number {
  const raw = places[id]![name];
  return typeof raw === 'number' ? raw : broken(`The kept place '${id}' has no proper '${name}'`);
}

export function spotOf(id: string): Spot | undefined {
  return Object.hasOwn(places, id) ? { at: triple(id, 'at'), level: number(id, 'level') } : undefined;
}

function readKept(id: string): Kept | undefined {
  const spot = spotOf(id);
  if (!spot || !('eye' in places[id]!)) return undefined;
  const { sky } = places[id]!;
  return { ...spot, eye: triple(id, 'eye'), look: triple(id, 'look'), fov: number(id, 'fov'), ...sky ? { sky: sky as OldSky } : {} };
}

export function keptOf(id: string): Result<Kept, { kind: 'ground-record'; id: string }> {
  const kept = readKept(id);
  return kept ? succeeded(kept) : failed({ kind: 'ground-record', id });
}

export function recordedPlace(maker: Maker): Kept {
  const record = keptOf(maker);
  return record.ok ? record.value : broken(`No ground record for '${record.error.id}'`);
}
