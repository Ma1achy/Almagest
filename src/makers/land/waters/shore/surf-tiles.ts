import { GRAIN_PATTERNS, GRAIN_TEXELS } from './grain';
import { NET_LEVELS, NET_TEXELS } from './net';

// source: OURS, the grain of white water and the net of foam lie one behind the other in one run of bytes, so that a hand sends both at once and the chip takes each from its place
const GRAIN_BYTES = GRAIN_PATTERNS * GRAIN_TEXELS ** 3;
export const netSide = (level: number) => NET_TEXELS >> level;
const netFirst = (level: number) => { let at = GRAIN_BYTES; for (let n = 0; n < level; n++) at += netSide(n) ** 2; return at; };
export const SURF_TILE_BYTES = netFirst(NET_LEVELS);

export const grainIn = ({ buffer, byteOffset }: Float32Array<ArrayBuffer>) => new Int8Array(buffer, byteOffset, GRAIN_BYTES);
export const netIn = ({ buffer, byteOffset }: Float32Array<ArrayBuffer>, level: number) => new Uint8Array(buffer, byteOffset + netFirst(level), netSide(level) ** 2);
