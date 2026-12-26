import type { KindScene } from '../../engine/scene';
import { madeScene } from '../../made/scenes';
import type { MadeThing, Spot } from '../../made/things';

/** The light ones, for the free tests. All the makers' pictures are in src/made/scenes.ts. */
export const scenes: readonly KindScene<MadeThing, Spot>[] = [madeScene('coast'), madeScene('entry')];
