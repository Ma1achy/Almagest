import type { Instance } from '../lines/galaxy/instance';

export type AtlasName = 'dots' | 'knots' | 'stars' | 'cores' | 'fgstars' | 'pieces' | 'strokes';
export type Pop = 'line' | 'old' | 'disc' | 'young' | 'hii';

interface LayerBase {
  gain: number;
  pop?: Pop;
  svgLayer?: 'background' | 'drawings' | 'arms' | 'dust' | 'cores' | 'knots' | 'dots' | 'stars';
}

export interface SpriteLayer extends LayerBase {
  kind: 'sprites';
  atlas: AtlasName;
  instances: readonly Instance[];
}

export interface RibbonLayer extends LayerBase {
  kind: 'ribbons';
  atlas: 'strokes';
  segs: Float32Array;
  segsU: Uint32Array;
  count: number;
}

export interface CapsuleLayer extends LayerBase {
  kind: 'capsules';
  caps: Float32Array;
  count: number;
}

export type InkLayer = SpriteLayer | RibbonLayer | CapsuleLayer;
