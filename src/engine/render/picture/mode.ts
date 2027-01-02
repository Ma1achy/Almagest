import { PLAIN } from '../camera/default-look';

export const RAY_READINGS = ['samples', 'steps', 'skipped', 'level'] as const;
export type RayReading = typeof RAY_READINGS[number];
export type LightMode = 'light' | 'dark-matter' | RayReading;

const MODES: Readonly<Record<string, LightMode>> = {
  'interstellar/light': 'light',
  ...Object.fromEntries(['cracks', 'light-seams', 'shaded-by', 'ground-faults', 'ground-sun', 'ground-sky', 'ground-back', 'ground-colour', 'hill-shadow', 'thing-shadow'].map(id => [id, 'light'] as const)),
  'light-picture/exact': 'light',
  'light-picture/marched': 'light',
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

const SEEN_THROUGH: Readonly<Record<string, string>> = {
  'light-picture/plain': PLAIN,
  'light-picture/signature': 'signature',
  'light-picture/eye': 'eye-without-limits',
  'light-picture/portrait': 'hubble-portrait',
};

export const pictureInstrument = (view: string | undefined, chosen?: string): string | undefined =>
  view !== undefined && Object.hasOwn(SEEN_THROUGH, view) ? SEEN_THROUGH[view] : chosen;

export const pictureMarched = (view?: string): boolean => view === 'light-picture/marched';

export function pictureExact(view?: string): boolean {
  return view === 'light-picture/exact';
}
