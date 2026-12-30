import type { LookId } from '../camera/graph/looks';
import { DEFAULT_LOOK, WHOLE_GALAXY_LOOK } from '../camera/default-look';

export const RAY_READINGS = ['samples', 'steps', 'skipped', 'level'] as const;
export type RayReading = typeof RAY_READINGS[number];
export type LightMode = 'light' | 'dark-matter' | RayReading;

const MODES: Readonly<Record<string, LightMode>> = {
  'interstellar/light': 'light',
  'light-picture/exact': 'light',
  'light-picture/plain': 'light',
  'light-picture/signature': 'light',
  'light-picture/eye': 'light',
  'light-picture/portrait': 'light',
  'interstellar/samples': 'samples',
  'galaxy-volumes/steps': 'steps',
  'galaxy-volumes/skipped': 'skipped',
  'galaxy-volumes/level': 'level',
  'galaxy-volumes/dark-matter': 'dark-matter',
};

export const pictureMode = (view?: string): LightMode | undefined => view === undefined ? 'light' : MODES[view];
export const rayReading = (mode: LightMode): number => RAY_READINGS.indexOf(mode as RayReading) + 1;

const LOOK_OF: Readonly<Record<string, LookId | undefined>> = {
  'light-picture/plain': undefined,
  'light-picture/signature': 'signature',
  'light-picture/eye': 'eye',
  'light-picture/portrait': 'portrait',
};

export const pictureLook = (view: string | undefined, whole = false): LookId | undefined =>
  view !== undefined && Object.hasOwn(LOOK_OF, view) ? LOOK_OF[view] : whole ? WHOLE_GALAXY_LOOK : DEFAULT_LOOK;

export function pictureExact(view?: string): boolean {
  return view === 'light-picture/exact';
}
