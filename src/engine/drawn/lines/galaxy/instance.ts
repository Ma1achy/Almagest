
export interface Instance {
  x: number;
  y: number;
  layer: number;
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
