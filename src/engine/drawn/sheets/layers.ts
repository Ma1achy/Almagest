/** Lists of marks as the first engine's processor made them (render/layers.ts there), without those of its card. */
import type { Instance } from '../lines/galaxy/instance';

/** The bitmap sheets. */
export type AtlasName = 'dots' | 'knots' | 'stars' | 'cores' | 'fgstars' | 'pieces' | 'strokes';
/** The population a layer is inked as on the colour plates. */
export type Pop = 'line' | 'old' | 'disc' | 'young' | 'hii';

/** What every layer carries: its weight and the population it is inked as (the plates' ink). */
interface LayerBase {
  /** the reference's uGain (1 for the key ink) */
  gain: number;
  /** the population: the colour plate's ink for the layer; the line work, when absent */
  pop?: Pop;
  /**
   * The SVG export's layer for this layer's marks (src/extras/export/svg.ts), when its atlas does
   * not say: M7's sky (the deep field's dots and drawings, the foreground stars) sets
   * `'background'`. A layer that names one sends all its marks there; a capsule layer that does not
   * is the hatching and the placed drawings (assigned by their drawings). No effect on drawing.
   */
  svgLayer?: 'background' | 'drawings' | 'arms' | 'dust' | 'cores' | 'knots' | 'dots' | 'stars';
}

export interface SpriteLayer extends LayerBase {
  kind: 'sprites';
  atlas: AtlasName;
  instances: readonly Instance[];
}

/** Textured ribbon segments (RIBBON_SEG_LAYOUT), CPU engine. */
export interface RibbonLayer extends LayerBase {
  kind: 'ribbons';
  atlas: 'strokes';
  segs: Float32Array;
  segsU: Uint32Array;
  count: number;
}

/** Pen-line capsules (CAPSULE_LAYOUT), CPU engine. */
export interface CapsuleLayer extends LayerBase {
  kind: 'capsules';
  caps: Float32Array;
  count: number;
}

export type InkLayer = SpriteLayer | RibbonLayer | CapsuleLayer;
