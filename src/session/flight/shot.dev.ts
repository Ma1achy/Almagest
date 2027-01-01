import shots from './shots.json';
import type { ShotEye } from './shot-flags.dev.mjs';

export interface ShotDestination {
  readonly address: string | null;
  readonly date: number | string | null;
  readonly lensDeg: number | null;
  readonly eye: ShotEye;
  readonly seed: number | null;
  readonly settings: Readonly<Record<string, number>>;
  readonly view?: string;
  readonly reason?: string;
}

const records: Readonly<Record<string, ShotDestination>> = shots;

export function designShot(name: string): ShotDestination | undefined {
  const record = Object.hasOwn(records, name) ? records[name] : undefined;
  return record;
}
