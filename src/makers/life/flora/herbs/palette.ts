import type { Pigment } from '../../../../core/physics/light/colour/pigment';
type Share = readonly [number, number, number];

export interface Paint { kind: number; refl: Share; tran?: Share; rough?: number; f0?: number; vein?: number; nv?: number; spot?: number; bump?: number; moss?: number }
export interface Look { star?: number; autumn?: number;   turf?: Pigment }
export class Palette {
  names: string[] = []; paints: Paint[] = [];
  material(name: string, make: () => Paint): number { let i = this.names.indexOf(name); if (i < 0) { i = this.names.length; this.names.push(name); this.paints.push(make()); } return i; }
  copy(): Palette { return Object.assign(new Palette(), { names: [...this.names], paints: [...this.paints] }); }
}
