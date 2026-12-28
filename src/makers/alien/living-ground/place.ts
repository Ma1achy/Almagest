import { type Draw, type Site, type Spot, type Stem, grown, life } from '../../flora/places/place';
import type { Skel } from '../../flora/growth/grow';
import { LOOK, type Scene, type Vector3 } from './kit.ts';
export * from '../../flora/places/place';
export const limbsOf = (s: Stem, o: Pick<Draw, 'browse' | 'place'> = {}): Skel => grown(s.S, { age: s.age, seed: s.id % 100003, crowd: s.crowd, side: s.side, lean: s.lean, ...life(s, o.browse), ...(o.place ?? {}) });
export const pool = (): undefined => undefined;
export interface Trees { stems: Stem[]; look: Draw['look']; looks: Draw['looks']; browse?: number; place: Draw['place'] }
export function draw(sc: Scene, stems: Stem[], o: Draw & { share?: unknown }): { n: number[]; tris: number[]; kinds: number } { sc.trees.push({ stems, look: o.look, looks: o.looks, browse: o.browse, place: o.place, base: sc.base }); return { n: [0, 0, 0, 0, stems.length], tris: [0, 0, 0, 0], kinds: 0 }; }
export interface Bare { site: Site; colour: (x: number, y: number, p: Spot, fp: number) => Vector3; relief?: (x: number, y: number) => number; crowns?: (x: number, y: number, p: Spot, fp: number) => number; lift?: (x: number, y: number, p: Spot, fp: number) => number; bump?: number }
const finished = (sc: Scene) => LOOK.last === 'ground' && !!sc.bare || LOOK.last === 'water' && sc.waters.length > 0;
export function ground(sc: Scene, site: Site, o: Omit<Bare, 'site'> & { eye: Vector3; reach: number; n?: number }): void { if (!finished(sc)) sc.bare = { ...o, site }; }
export function water(sc: Scene, z: number, _R: number, _c: Vector3, loss: Vector3 = [1.6, 0.9, 1.4], rip = 0.02): void { if (!finished(sc)) sc.waters.push({ z, loss, rip }); }
