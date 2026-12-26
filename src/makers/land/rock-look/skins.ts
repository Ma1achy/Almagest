// How bodies of rock are coloured: the shared rock routine, asked with the piece that was hit, and what the place adds to it.
import { BD, bed, bit, f3, hash, mix, n2, n3, sat, smooth } from '../land-kinds/lib.ts';
import { type Rock, ROCK, lichen, rock } from '../land-kinds/matter.ts';
import { blend } from '../land-kinds/light.ts';
import { type Out, type Site, over } from '../land-kinds/tiles.ts';
import { HIT } from './blocks.ts'; import { PILLAR } from './columns.ts'; import { STONE } from './boulders.ts';
const P = { id: 0, edge: 9, hard: 0.5, bed: 0, age: 0.5 };
/** Skin of a jointed or bedded body at the point just asked. */
export function blockSkin(R: Rock, Q: Site, S: Out, s: number, big = 1): void { P.id = HIT.id; P.edge = Math.max(0, HIT.edge); P.hard = HIT.hard; P.bed = HIT.bed; P.age = bit(HIT.id, 15); rock(R, Q, S, s, big, P); }
/** Skin of a fallen piece: fresher than the wall it came from. */
export function stoneSkin(R: Rock, Q: Site, S: Out, s: number, size = 1): void { const id = STONE.id; P.id = id; P.edge = 9; P.hard = bit(id, 3); P.bed = id & 1023; P.age = 0.55 * bit(id, 13); rock(R, Q, S, s + (id & 7), size, P); }
/** Basalt that set in columns. Where the columns come from: BASALT is dense, dark, fine-grained, with a few gas holes. */
export const BASALT: Rock = { ...ROCK.basalt!, crack: undefined, pits: { L: 0.014, deep: 0.35, share: 0.10 }, rust: 0.22, dark: 0.35, lichen: 0, mottle: 0.09, rough: 0.011 } as unknown as Rock;
const WEED = blend({ humus: 0.5, moss: 0.42, goethite: 0.2 }), TAR = blend({ lichenBlack: 1 });
export interface Shore { /** water level, m */ sea: number; /** height the swell wets, m */ wet: number }
/** Column faces: level growth bands on the sides, a little lichen on tops; near the sea weed, then a black lichen belt, then grey and gold crusts, as on every rocky shore (marlin.ac.uk and EUNIS habitat pages, search summaries). */
export function columnSkin(Q: Site, S: Out, s: number, sea?: Shore): void {
  const { x, y, fp } = Q, z = Q.at, w = PILLAR.width, id = PILLAR.id, side = Math.abs(Q.nz) < 0.6; P.id = PILLAR.piece; P.edge = Math.max(PILLAR.joint, 0.004); P.hard = 0.5; P.bed = PILLAR.piece & 1023; P.age = 0.3 + 0.7 * bit(PILLAR.piece, 5); rock(BASALT, Q, S, s, 0.9, P);
  if (side) { const L = 0.085 * w / 0.5 * (0.8 + 0.5 * bit(hash(id, PILLAR.face, 3), 0)); if (L > 2.5 * fp) { bed(z + 0.012 * n3(x / 0.12, y / 0.12, z / 0.12, s + 61), L, hash(id, PILLAR.face, 7)); const k = smooth(2.5, 6, L / fp) * (0.4 + 0.6 * sat(0.5 + n3(x / 0.4, y / 0.4, z / 0.3, s + 62))); S.h += k * L * (0.022 * smooth(0, 0.5, BD.t) * smooth(1, 0.8, BD.t) + 0.016 * (bit(BD.id, 0) - 0.5)); } }
  const base = 0.9 + 0.2 * bit(id, 10); S.r *= base; S.g *= base; S.b *= base;
  const up = sea ? z - sea.sea + 0.25 * n3(x / 1.4, y / 1.4, z / 0.8, s + 63) + 0.12 * n3(x / 0.3, y / 0.3, z / 0.3, s + 64) : 9, top = sea ? sea.wet : -9; if (sea) {
    const weed = smooth(0.55 * top, 0.15 * top, up) * smooth(-0.5, 0.5, f3(x, y, z, 0.45, 0.5, fp, s + 65, 5) + 0.4), tar = smooth(0.35 * top, 0.7 * top, up) * smooth(1.5 * top, 1.05 * top, up); over(S, TAR, 0.62 * tar * smooth(-0.9, 0.4, f3(x, y, z, 0.7, 0.45, fp, s + 66, 6)), 1); over(S, WEED, 0.85 * weed); S.a = mix(S.a, 0.9, weed); S.wet = 0.95 * smooth(1.0 * top, 0.55 * top, up); }
  const dry = smooth(1.3 * top, 1.9 * top, up); if (dry > 0) lichen(0.85 * dry * (side ? 0.35 : 1), Q, S, s + 67, 0.10 * smooth(1.6 * top, 2.4 * top, up) * (sea ? 1 : 0.2)); void mix; void n2;
}
