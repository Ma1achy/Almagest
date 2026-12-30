import { DEFAULT_LOOK, type LookId } from '../camera/graph/looks';

export const RAY_READINGS = ['samples', 'steps', 'skipped', 'level'] as const;
export type RayReading = typeof RAY_READINGS[number];
export type LightMode = 'light' | 'dark-matter' | RayReading;

const MODES: Readonly<Record<string, LightMode>> = {
  'interstellar/light': 'light',
  'light-picture/exact': 'light',
  'light-picture/plain': 'light',
  'interstellar/samples': 'samples',
  'galaxy-volumes/steps': 'steps',
  'galaxy-volumes/skipped': 'skipped',
  'galaxy-volumes/level': 'level',
  'galaxy-volumes/dark-matter': 'dark-matter',
};

export const pictureMode = (view?: string): LightMode | undefined => view === undefined ? undefined : MODES[view];
export const rayReading = (mode: LightMode): number => RAY_READINGS.indexOf(mode as RayReading) + 1;

export const pictureLook = (view?: string): LookId | undefined => view === 'light-picture/plain' ? undefined : DEFAULT_LOOK;

export function pictureExact(view?: string): boolean {
  return view === 'light-picture/exact';
}
