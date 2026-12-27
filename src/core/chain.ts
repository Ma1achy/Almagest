/**
 * The one chain of seeds: universe -> group -> galaxy -> place -> system -> body -> world -> land -> community -> species -> stand -> individual -> part. The seed of a thing is made from its parent's, the name of its layer and its place in the parent:
 * a whole number that never changes, a cell of a lattice, or a name. So the same address gives the same thing, whoever asks, in any order, and a new thing never changes an old one.
 * No maker has a seed of its own: it takes one from here. The mixing is core/stream/index.ts, whose bits are the same in shaders and in Rust.
 *
 *   const oak = byName(childOf(world, 'community', region), 'species', 'tree 3'), mine = inCell(oak, 'individual', face, level, i, j), lean = draw(mine, 'tree.lean');
 *
 * A layer gives its child ranges by its causes, and the child draws within them. What belongs to a thing itself is asked with a name of its own (`draw`), never by counting on.
 */
import { stream, streamOf } from './stream';

export const LAYERS = ['universe', 'group', 'galaxy', 'place', 'system', 'body', 'world', 'land', 'community', 'species', 'stand', 'individual', 'part'] as const;
export type Layer = (typeof LAYERS)[number];

/** `index`: which child, a whole number of 32 bits that stays the child's own: never its place in a list that may grow. */
export const childOf = (parent: number, layer: Layer, index = 0): number => stream(parent, `chain.${layer}`, index);
/** The child that has a cell of a cube's face to itself, or the `n`th there. */
export const inCell = (parent: number, layer: Layer, face: number, level: number, i: number, j: number, n = 0): number =>
  streamOf(streamOf(streamOf(stream(parent, `chain.${layer}`, face * 64 + level), CELL_I, i), CELL_J, j), CELL_N, n);
/** The child that has a cell of a lattice in space to itself, or the `n`th there. */
export const inSpace = (parent: number, layer: Layer, level: number, x: number, y: number, z: number, n = 0): number =>
  streamOf(streamOf(streamOf(streamOf(stream(parent, `chain.${layer}`, level), SPACE_X, x), SPACE_Y, y), SPACE_Z, z), CELL_N, n);
const SPACE_X = 0x73706378, SPACE_Y = 0x73706379, SPACE_Z = 0x7370637a;
/** `childOf` with 53 bits, for layers with more children than 32 bits keep apart: stars. Its lower 32 bits are `childOf`. */
export const wideChild = (parent: number, layer: Layer, index = 0): number => (stream(parent, `chain.${layer}.high`, index) & 0x1fffff) * 4294967296 + childOf(parent, layer, index);
const CELL_I = 0x63656c69, CELL_J = 0x63656c6a, CELL_N = 0x63656c6e, NAME = 0x6e616d65;
/** The child that goes by a name: of a kept record, or of a kind that others may join later. */
export function byName(parent: number, layer: Layer, name: string): number { let s = childOf(parent, layer, name.length); for (let i = 0; i < name.length; i++) s = streamOf(s, NAME, name.charCodeAt(i)); return s; }
/** From 0 up to but not 1, for one question about a thing; `use` is a stream's name, 'tree.lean'. */
export const draw = (seed: number, use: string, index = 0): number => stream(seed, use, index) / 4294967296;
/** The same with a bell's chances: mean 0, spread 1. */
export const bellDraw = (seed: number, use: string, index = 0): number => Math.sqrt(-2 * Math.log(1 - draw(seed, use, 2 * index))) * Math.cos(2 * Math.PI * draw(seed, use, 2 * index + 1));
