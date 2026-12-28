import { RADIATIVE_SPLAT_3D_BYTES } from '../../../../generated/abi.gen';
import { VT_STORED } from '../../../../universe/web/lattice';
import { VT_NODE_BYTES } from '../layout';

// source: host.ts node buffer and pool.ts r16float slots, one weight per dynamic point in renderer.ts.
export const TREE_ROOM = { nodes: 65536, dustSlots: 768 };
const SLOT_BYTES = VT_STORED ** 3 * Uint16Array.BYTES_PER_ELEMENT;
const STAR_BYTES = RADIATIVE_SPLAT_3D_BYTES + Float32Array.BYTES_PER_ELEMENT;

export function treeUse(nodes: number, dustSlots: number, stars: number) {
  return { nodes, dustSlots, stars, bytes: nodes * VT_NODE_BYTES + dustSlots * SLOT_BYTES + stars * STAR_BYTES };
}

export function treeBudget(stars: number, short: boolean, laptopStars: number) {
  return treeUse(TREE_ROOM.nodes, TREE_ROOM.dustSlots, short ? Math.min(stars, laptopStars) : stars);
}

export type TreeUse = ReturnType<typeof treeUse>;
