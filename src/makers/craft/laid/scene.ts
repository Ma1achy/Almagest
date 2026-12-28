// source: living-ground/kit.ts, dress.wgsl, built.wgsl, stuff.wgsl
export type Vector3 = readonly [number, number, number];
export type Rows = readonly number[];

export interface LaidMesh {
  data?: ArrayLike<number>;
  corners: number;
  triangles: number;
  p: ArrayLike<number>;
  n: ArrayLike<number>;
  t: ArrayLike<number>;
  c: ArrayLike<number>;
  f: ArrayLike<number>;
  m: ArrayLike<number>;
  s?: ArrayLike<number>;
}

export interface LaidMaterial {
  kind: number;
  refl: Vector3;
  tran?: Vector3;
  rough?: number;
  f0?: number;
  vein?: number;
  nv?: number;
  tex?: number;
  bump?: number;
  moss?: number;
  spot?: number;
  lichen?: number;
  emit?: Vector3;
  held?: boolean;
  raw?: readonly number[];
  warm?: readonly [number, number, number, number];
}

export interface LaidCopy {
  mesh: number;
  m: Rows;
  tint: Vector3;
}

export interface LaidScene {
  meshes: readonly LaidMesh[];
  materials: readonly LaidMaterial[];
  copies: Iterable<LaidCopy>;
}

export interface LaidMaker<A = unknown> {
  scene(ask: A): LaidScene;
  cut?(cut: unknown, level: number): LaidMesh;
  most?: number;
  version: string;
}
