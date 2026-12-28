import type { KindScene } from '../../engine/things/scene';
import { madeScenes } from './presets';
import type { MadeThing, Spot } from '../../makers/made/things';

export const scenes: readonly KindScene<MadeThing, Spot>[] = madeScenes(['coast', 'entry']);
