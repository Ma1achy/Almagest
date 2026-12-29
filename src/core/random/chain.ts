import { cos, log } from '../math/det';
import { stream, streamOf } from '../stream';

export const LAYERS = ['universe', 'group', 'galaxy', 'place', 'system', 'body', 'world', 'land', 'community', 'species', 'stand', 'individual', 'part'] as const;
export type Layer = (typeof LAYERS)[number];

export const childOf = (parent: number, layer: Layer, index = 0): number => stream(parent, `chain.${layer}`, index);
export const inCell = (parent: number, layer: Layer, face: number, level: number, i: number, j: number, n = 0): number =>
  streamOf(streamOf(streamOf(stream(parent, `chain.${layer}`, face * 64 + level), CELL_I, i), CELL_J, j), CELL_N, n);
export const inSpace = (parent: number, layer: Layer, level: number, x: number, y: number, z: number, n = 0): number =>
  streamOf(streamOf(streamOf(streamOf(stream(parent, `chain.${layer}`, level), SPACE_X, x), SPACE_Y, y), SPACE_Z, z), CELL_N, n);
const SPACE_X = 0x73706378, SPACE_Y = 0x73706379, SPACE_Z = 0x7370637a;
export const wideChild = (parent: number, layer: Layer, index = 0): number => (stream(parent, `chain.${layer}.high`, index) & 0x1fffff) * 4294967296 + childOf(parent, layer, index);
const CELL_I = 0x63656c69, CELL_J = 0x63656c6a, CELL_N = 0x63656c6e, NAME = 0x6e616d65;
export function byName(parent: number, layer: Layer, name: string): number { let s = childOf(parent, layer, name.length); for (let i = 0; i < name.length; i++) s = streamOf(s, NAME, name.charCodeAt(i)); return s; }
export const draw = (seed: number, use: string, index = 0): number => stream(seed, use, index) / 4294967296;
export const bellDraw = (seed: number, use: string, index = 0): number => Math.sqrt(-2 * log(1 - draw(seed, use, 2 * index))) * cos(2 * Math.PI * draw(seed, use, 2 * index + 1));
