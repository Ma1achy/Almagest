import type { LevelMark } from '../engine/level';
import { levelViews, type LevelView } from '../engine/debug-views';
import type { Depth } from '../engine/level-depth';
import type { CataloguePicture } from './catalogue-view';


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

