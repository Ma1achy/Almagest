/** What the makers of small plants colour their meshes with: a list of named materials, filled as they ask. It stands where living-ground had its scene file. */
import type { Pigment } from '../../engine/matter/pigment';
type Share = readonly [number, number, number];

/** `refl` and `tran`: shares sent back and let through, red green blue. `kind`: 0 a thin leaf or petal, 2 stone, 4 plain. */
export interface Paint { kind: number; refl: Share; tran?: Share; rough?: number; f0?: number; vein?: number; nv?: number; spot?: number; bump?: number; moss?: number }
export interface Look { star?: number; autumn?: number; /** Pigments of the common ground plants, on worlds where they are not Earth's. */ turf?: Pigment }
export class Palette {
  names: string[] = []; paints: Paint[] = [];
  material(name: string, make: () => Paint): number { let i = this.names.indexOf(name); if (i < 0) { i = this.names.length; this.names.push(name); this.paints.push(make()); } return i; }
}
