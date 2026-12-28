import type { KindScene } from '../../../engine/run/things/scene';
import { madeScenes } from './presets';
import type { MadeThing, Spot } from '../../../makers/built/made/things';

export const scenes: readonly KindScene<MadeThing, Spot>[] = madeScenes(['coast', 'entry']);
