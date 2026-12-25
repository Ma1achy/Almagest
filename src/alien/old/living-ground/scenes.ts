/** A wide view of wooded land, for the views of floating islands (living-ground/scenes.ts `scene`): the scene keeps its trees; ground and water are the engine's. */
import { Scene, type V3 } from './kit.ts';
import { type Draw, type Site, type Stem, draw } from './place.ts';
export interface View { scene: Scene; view: Record<string, number | number[]> }
export interface Setup { site: Site; stems: Stem[]; look?: Draw['look']; place?: Draw['place']; near?: Draw['near']; view?: View['view']; at: V3; to: [number, number]; fov?: number; [other: string]: unknown }
export function scene(o: Setup): View { const sc = new Scene(); draw(sc, o.stems, { eye: o.at, look: o.look, near: o.near, place: o.place }); return { scene: sc, view: { ...o.view } }; }
