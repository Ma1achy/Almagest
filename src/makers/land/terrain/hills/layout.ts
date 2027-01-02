import type { Crater } from '../craters-law';

export const craterFields = [
  'size', 'R', 'n1', 'depth', 'rim', 'complex', 'left', 'fill', 'fresh', 'dug', 'wall',
  'streaks', 'id', 'ph', 'roundM', 'sheets', 'lavaN1',
] as const satisfies readonly (keyof Crater)[];

export const craterVectors = ['c', 'east', 'north'] as const;

export const sampleFields = [
  'x', 'y', 'z', 'base', 'plainAge', 'soilM', 'h', 'n1', 'fresh', 'rubble', 'bared',
  'roughM', 'broadM', 'fineM', 'slope',
] as const;
export const field = Object.fromEntries(sampleFields.map((name, i) => [name, i])) as Record<typeof sampleFields[number], number>;
