import type { LevelMark } from '../engine/level';
import type { Depth } from '../engine/level-depth';
import type { CataloguePicture } from './catalogue-view';

export const hosts = ['universe', 'galaxies', 'ground', 'sea', 'clouds', 'air', 'volume', 'march',
  'stars', 'planets', 'moons', 'rings', 'water'] as const;

export const things = ['alien-animal', 'alien-things', 'alien-wild', 'animal', 'beech-wood', 'far-wood',
  'fern', 'floating-isle', 'fungi', 'ground-pieces', 'hanging-rock', 'herb', 'laid-building', 'laid-things',
  'loose-stones', 'made-thing', 'old-town', 'old-works', 'place-things', 'rock-place', 'rock-roof',
  'rock-wall', 'sea-isle', 'sea-life', 'small-life', 'space-ship', 'space-station', 'standing-mist',
  'template', 'thrown-melt', 'tree'] as const;

export const levelViews = [...hosts, ...things];
export type LevelView = typeof levelViews[number];

export function levelView(name: string): LevelView {
  const view = levelViews.find(v => v === name);
  if (!view) throw new RangeError(`Unknown level view ${name}. Choose one of ${levelViews.join(', ')}`);
  return view;
}

export interface LevelFrame {
  name: LevelView;
  width: number;
  height: number;
  catalogue?: CataloguePicture;
  march?: { rays: number; steps: number; samples: number; walkCut: number; stepCut: number };
  marks: LevelMark[];
  covers: LevelMark[];
  depth?: Depth;
}

