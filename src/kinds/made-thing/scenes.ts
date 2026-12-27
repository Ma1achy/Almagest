import type { KindScene } from '../../engine/things/scene';
import { madeScene } from '../../makers/made/scenes';
import type { MadeThing, Spot } from '../../makers/made/things';

export const scenes: readonly KindScene<MadeThing, Spot>[] = [madeScene('coast'), madeScene('entry')];
