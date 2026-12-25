/** The engine's copy of the old maker of places, and in place of what filled the picture of one camera (`draw`, `ground`, `water` of living-ground/place.ts): the scene keeps the trees, the ground and the water that were asked for, and the engine draws them with its own. */
import { type Draw, type Site, type Spot, type Stem, grown, life } from '../../../flora/old/place';
import type { Skel } from '../../../flora/old/grow';
import { Enough, LOOK, type Scene, type V3 } from './kit.ts';
export * from '../../../flora/old/place';
/** Skeleton of a tree as it grows close by, for things that sit on its limbs or hang between trunks. */
export const limbsOf = (s: Stem, o: Pick<Draw, 'browse' | 'place'> = {}): Skel => grown(s.S, { age: s.age, seed: s.id % 100003, crowd: s.crowd, side: s.side, lean: s.lean, ...life(s, o.browse), ...(o.place ?? {}) });
export const pool = (): undefined => undefined;
export interface Trees { stems: Stem[]; look: Draw['look']; looks: Draw['looks']; browse?: number; place: Draw['place'] }
export function draw(sc: Scene, stems: Stem[], o: Draw & { share?: unknown }): { n: number[]; tris: number[]; kinds: number } { sc.trees.push({ stems, look: o.look, looks: o.looks, browse: o.browse, place: o.place, base: sc.base }); return { n: [0, 0, 0, 0, stems.length], tris: [0, 0, 0, 0], kinds: 0 }; }
/** What the bare ground of a place looks like: height and colour at a point for a foot of `fp` metres. */
export interface Bare { site: Site; colour: (x: number, y: number, p: Spot, fp: number) => V3; relief?: (x: number, y: number) => number; crowns?: (x: number, y: number, p: Spot, fp: number) => number; lift?: (x: number, y: number, p: Spot, fp: number) => number; bump?: number }
export function ground(sc: Scene, site: Site, o: Omit<Bare, 'site'> & { eye: V3; reach: number; n?: number }): void { sc.bare = { ...o, site }; if (LOOK.last === 'ground') throw new Enough(sc); }
export function water(sc: Scene, z: number, _R: number, _c: V3, loss: V3 = [1.6, 0.9, 1.4], rip = 0.02): void { sc.waters.push({ z, loss, rip }); if (LOOK.last === 'water') throw new Enough(sc); }
