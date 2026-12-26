/**
 * Sprite instances: one bitmap mark each, as the reference's instance row
 * [x, y, tile, alpha, m0, m1, m2, m3] (app23.js:L171), in plate units (800 × 800, y down).
 *
 * The GPU struct is `Instance` in src/shaders/common/instance.wgsl. Its layout is described here
 * once (INSTANCE_LAYOUT) and checked against the WGSL declaration by tests/unit/layout.test.ts.
 * Plain data only: the CPU fallback reads the same objects.
 */

export interface Instance {
  /** centre, plate units */
  x: number;
  y: number;
  /** layer (cell) of the atlas */
  layer: number;
  /** ink alpha */
  alpha: number;
  /** 2 × 2 affine, column-major (as GLSL mat2) */
  m: readonly [number, number, number, number];
}

export type WgslScalar = 'f32' | 'u32' | 'i32';
export type WgslType = WgslScalar | `vec${2 | 3 | 4}<${WgslScalar}>`;

export interface FieldLayout {
  name: string;
  type: WgslType;
  offset: number;
  size: number;
}

export interface StructLayout {
  name: string;
  size: number;
  align: number;
  fields: readonly FieldLayout[];
}
