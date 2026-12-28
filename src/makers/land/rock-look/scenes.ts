import { bit, cell2D, CELL_SAMPLE, fractalNoise2D, fractalNoise3D, hash, mix, noise2D, noise3D, sat, smooth } from '../patterns/lib.ts';
import type { Cam, Land } from '../patterns/render.ts'; import type { Entry } from '../patterns/scenes.ts'; import { type SkyKind, blend } from '../patterns/light.ts';
import { ROCK, type Rock, SOIL, earth, lay, rock, rubble, sand, turf } from '../patterns/matter.ts'; import { type Out, type Site, blank, over, reset, tint } from '../patterns/tiles.ts';
import { DRY } from '../patterns/lands/dry.ts'; import { WET, causeway } from '../patterns/lands/wet.ts';
import { type Cut, blocks } from './blocks.ts'; import { type Heap, boulders } from './boulders.ts'; import { blockSkin, stoneSkin } from './skins.ts';
const AIR: SkyKind = { kind: 'air' }, OVER: SkyKind = { kind: 'glow', top: [0.33, 0.34, 0.36], low: [0.22, 0.235, 0.255], beam: 0.06, size: 0.2, beta: [0.8e-4, 0.95e-4, 1.2e-4] }, B = blank();
interface Wall { cut: Cut; rock: Rock;   big?: number; ground(x: number, y: number, fp: number): number; floor(Q: Site, S: Out): void; heap?: Heap; heapRock?: Rock;   roof(x: number, y: number): number; more?(Q: Site, S: Out, on: 'wall' | 'stone'): void }
let met = 0;
const wall = (W: Wall, rest: Omit<Land, 'base' | 'matter' | 'solid'> & Partial<Land>): Land => ({
  c0: 0.004, K: 14, ...rest, base: W.ground, roof: (x, y) => Math.max(W.roof(x, y), W.heap ? W.ground(x, y, 1) + W.heap.sizes[0]! * 1.1 : -1e9),
  solid: (x, y, z, g, fp) => { let d = g; met = 0; const b = blocks(W.cut, x, y, z, fp); if (b < d) { d = b; met = 1; } if (W.heap) { const s = boulders(W.heap, x, y, z, g, fp); if (s < d) { d = s; met = 2; } } return d; },
  matter: (Q, S) => { if (Q.solid && met === 2) { stoneSkin(W.heapRock ?? W.rock, Q, S, W.cut.seed + 40, W.big); W.more?.(Q, S, 'stone'); } else if (Q.solid) { blockSkin(W.rock, Q, S, W.cut.seed + 20, W.big); W.more?.(Q, S, 'wall'); } else W.floor(Q, S); },
});
const apron = (y: number, foot: number, h: number, t = 0.68) => { const d = foot - y; return d < 0 ? h : Math.max(0, h - t * d) + 0.12 * Math.exp(-(((d - h / t) / 0.8) ** 2)) * Math.min(1, h); };

const withoutCrack = (r: Rock): Rock => { const { crack: _c, ...rest } = r; return rest; };
const withoutCrackAndPits = (r: Rock): Rock => { const { crack: _c, pits: _p, ...rest } = r; return rest; };

const GRAN: Rock = { ...withoutCrack(ROCK.granite!), rust: 0.14, dark: 0.3, lichen: 0.5, mottle: 0.12, rough: 0.009 };
const gFront = (x: number, z: number) => 9 + 1.7 * noise2D(x / 6.5, 2, 511) + 0.8 * noise2D(x / 2.4, 5, 512) + 0.13 * z + 0.5 * noise2D(x / 5, z / 4, 513), gTop = (x: number, y: number) => 9.5 + 2.2 * noise2D(x / 7, y / 9, 514) + 0.8 * noise2D(x / 2.6, y / 2.6, 515);
const GCUT: Cut = { seed: 510, stand: true, fresh: 0.12, bed: 1.5, uneven: 1, wide: 1.1, long: 1.3, way: 0.12, angle: 1.45, dip: 0.07, dipWay: 1.2, back: 0.35, ragged: 1.9, open: 0.04, worn: 0.09, rough: 0.018, outline: (x, y, z) => Math.max((gFront(x, z) - y) * 0.97, z - gTop(x, y)) };
const gFloor = (x: number, y: number, fp: number) => 0.20 * fractalNoise2D(x, y, 7, 0.95, fp, 516, 5) + 0.9 * smooth(1, 10, y) + 0.02 * y;
const GHEAP: Heap = { seed: 520, sizes: [1.5, 0.7, 0.32], worn: 0.06, rough: 0.02, ground: (x, y) => gFloor(x, y, 0.3), cover: (x, y, k) => [0.18, 0.28, 0.35][k]! * smooth(2.5, 7.5, y + 1.2 * noise2D(x / 4, y / 4, 517)) + 0.02 };
const heath = (Q: Site, S: Out) => { earth(SOIL.brown, 0.02, Q, S, 530, ROCK.granite!, 0.10); turf(blend({ grass: 0.55, dryGrass: 0.45 }), 0.07, Q, reset(B), 531); lay(S, B, smooth(-0.5, 0.35, fractalNoise2D(Q.x, Q.y, 2.6, 0.5, Q.fp, 532, 7) + 0.5 - 0.10 * Q.y), true); };
const GRANITE = (cam: Partial<Cam> = {}, sky = AIR, sun: [number, number] = [27, 205]) => wall({ cut: GCUT, rock: GRAN, ground: gFloor, floor: heath, heap: GHEAP, roof: (_x, y) => (y > 5.5 ? 13.5 : -1e9) }, { sky, sun, cam: { x: 0, y: -7, up: 1.65, yaw: 88, pitch: 10, fov: 62, ...cam }, ...(sky === OVER ? { exposure: 0.9 } : {}) });

const SAND: Rock = {
  ...withoutCrack(ROCK.sandstone!),
  of: { quartz: 0.86, haematite: 0.018, goethite: 0.035, clay: 0.06, illite: 0.04 },
  beds: { L: 0.62, step: 0, tone: 0.17, lam: 0.016, dip: [0.05, 0.4], cross: 0.34 },
  pits: { L: 0.07, deep: 0.35, share: 0.07 },
  rust: 0.25, dark: 0.5, lichen: 0, mottle: 0.07, rough: 0.008,
};
const sFront = (x: number, z: number) => 10 + 2.6 * noise2D(x / 9, 1, 541) + 0.7 * noise2D(x / 3, 4, 542) + 0.22 * z, sTop = (x: number, y: number) => 13 + 1.8 * noise2D(x / 12, y / 12, 543);
const SCUT: Cut = { seed: 540, massive: 0.42, bed: 0.55, uneven: 1, wide: 2.3, long: 2.6, way: 1.5, angle: 1.35, dip: 0.064, dipWay: 0.4, back: 1.1, ragged: 1.2, open: 0.022, worn: 0.045, rough: 0.022, outline: (x, y, z) => Math.max((sFront(x, z) - y) * 0.95, z - sTop(x, y)) };
const sFloor = (x: number, y: number, fp: number) => 0.4 * fractalNoise2D(x, y, 9, 0.9, fp, 544, 5) + apron(y, sFront(x, 0) + 0.6, 1.9 + 0.8 * noise2D(x / 5, 3, 545), 0.62);
const SHEAP: Heap = { seed: 550, sizes: [1.1, 0.5, 0.24], worn: 0.05, rough: 0.012, ground: (x, y) => sFloor(x, y, 0.3), cover: (x, y, k) => [0.16, 0.26, 0.34][k]! * smooth(2, 7, y + 1.5 * noise2D(x / 4, y / 4, 546)) + 0.015 };
const dry = (Q: Site, S: Out) => { sand(SOIL.redDune, Q, S, 551, 0.4, 0.10, 0.8); rubble(SAND, 0.16, 0.5, 0.15, 0.5, Q, reset(B), 552, SOIL.redDune); lay(S, B, smooth(-0.1, 0.6, 0.12 * (Q.y - 5) + 0.6 * fractalNoise2D(Q.x, Q.y, 3, 0.5, Q.fp, 553, 6))); };
const SANDSTONE = (cam: Partial<Cam> = {}, sky = AIR, sun: [number, number] = [31, 215]) => wall({ cut: SCUT, rock: SAND, ground: sFloor, floor: dry, heap: SHEAP, roof: (_x, y) => (y > 4.5 ? 16 : -1e9) }, { sky, sun, cam: { x: 0, y: -7, up: 1.65, yaw: 86, pitch: 13, fov: 64, ...cam }, ...(sky === OVER ? { exposure: 0.9 } : {}) });

const LIME: Rock = {
  ...withoutCrack(ROCK.limestone!),
  beds: { L: 0.5, step: 0, tone: 0.07, dip: [0.12, 2] },
  pits: { L: 0.05, deep: 0.3, share: 0.08 },
  dark: 0.4, lichen: 0.25, rough: 0.010,
};
const cFront = (x: number) => 17 + 2.5 * noise2D(x / 11, 1, 561) + 1.1 * noise2D(x / 4, 2, 562), cFloor = (x: number, y: number, fp: number) => 0.3 * fractalNoise2D(x, y, 8, 0.9, fp, 563, 5) + apron(y, cFront(x) + 0.5, 7.4 + 1.6 * noise2D(x / 8, 1, 564), 0.67) * (1 + 0.05 * noise2D(x / 2.5, y / 5, 565));
const CCUT: Cut = { seed: 560, massive: 0.35, bed: 0.7, uneven: 0.9, wide: 1.5, long: 1.3, way: 1.45, angle: 1.5, dip: 0.12, dipWay: 2, back: 0.6, ragged: 1.7, open: 0.03, worn: 0.03, rough: 0.03, outline: (x, y, z) => Math.max((cFront(x) + 0.12 * z - y) * 0.97, z - 25 - 2 * noise2D(x / 9, y / 9, 566)) };
const CHEAP: Heap = { seed: 570, sizes: [1.3, 0.62, 0.3], worn: 0.03, rough: 0.012, ground: (x, y) => cFloor(x, y, 0.3), cover: (x, y, k) => { const down = sat((cFront(x) - y) / 13), on = smooth(-0.6, 1.2, cFloor(x, y, 1) - 0.1) + 0.12; return on * (k === 0 ? 0.02 + 0.30 * down ** 2 : k === 1 ? 0.10 + 0.45 * down : 0.45 + 0.1 * down); } };
const GREY: Rock = { ...LIME, rust: 0.12 } as Rock, SCREE = (cam: Partial<Cam> = {}) => wall({ cut: CCUT, rock: LIME, heapRock: GREY, ground: cFloor, floor: (Q, S) => { rubble(GREY, 0.2, 0.93, 0.05, 0.6, Q, S, 571, SOIL.pale); const g = smooth(0.35, 0.05, Q.z) * smooth(-0.3, 0.6, fractalNoise2D(Q.x, Q.y, 3, 0.5, Q.fp, 572, 6)); if (g > 0) { turf(blend({ grass: 0.6, dryGrass: 0.4 }), 0.06, Q, reset(B), 573); lay(S, B, g, true); } }, heap: CHEAP, roof: (_x, y) => (y > 11 ? 29 : -1e9) }, { sky: AIR, sun: [38, 235], cam: { x: 0, y: -3, up: 1.65, yaw: 80, pitch: 13, fov: 62, ...cam } });

const DARKR: Rock = { ...withoutCrackAndPits(ROCK.basalt!), rust: 0.25, dark: 0.3, lichen: 0.25, mottle: 0.1, rough: 0.007 };
const wTop = (x: number, y: number) => 0.20 + 0.16 * noise2D(x / 2.4, y / 2.0, 581) + 0.10 * noise2D(x / 0.8, y / 0.7, 582) + 0.05 * (y - 1) + 0.5 * smooth(5, 8, y + 0.8 * noise2D(x / 2, 1, 583)), wash = (x: number, y: number) => smooth(-0.10, 0.10, 0.30 * noise2D(x / 1.3, y / 1.1, 585) + 0.10 * noise2D(x / 0.3, y / 0.3, 586) + 0.45 * (x - 0.05) - 0.03 * y);
const WCUT: Cut = { seed: 580, massive: 0.3, bed: 0.16, uneven: 0.9, wide: 3.6, long: 4.2, way: 0.5, angle: 1.35, dip: 0.09, dipWay: 2.2, back: 0.03, ragged: 0.16, open: 0.012, worn: 0.02, rough: 0.007, outline: (x, y, z) => z - wTop(x, y) };
const WETDRY: Land = wall({ cut: WCUT, rock: DARKR, big: 0.5, ground: (x, y, fp) => 0.03 + 0.04 * fractalNoise2D(x, y, 1.4, 0.8, fp, 584, 5), floor: (Q, S) => { rubble(DARKR, 0.06, 0.8, 0.8, 0.55, Q, S, 588, SOIL.grey); S.wet = 1; }, roof: (x, y) => (y > -3 && y < 60 ? wTop(x, y) + 0.3 : -1e9), more: (Q, S) => { const pool = smooth(0.05, -0.02, Q.at - wTop(Q.x, Q.y) + 0.10) * smooth(0.8, 0.97, Q.nz); S.wet = wash(Q.x, Q.y) * (0.75 + 0.25 * pool); S.h *= 1 - 0.75 * S.wet * pool; } }, { sky: AIR, sun: [30, 58], exposure: 0.8, cam: { x: 0, y: 0, up: 1.35, yaw: 88, pitch: -17, fov: 60 }, c0: 0.0015, water: { milk: 0.05, fine: 1, tea: 0.3, rough: 0, wave: 0.003, flat: 0.06, level: () => 0.06 } });

const lFront = (x: number) => 46 + 7 * noise2D(x / 26, 1, 601) + 3 * noise2D(x / 9, 2, 602), lFloor = (x: number, y: number, fp: number) => { const d = lFront(x) - y; return -3.2 + 3.5 * smooth(-19, -24, y + 1.2 * noise2D(x / 4, y / 4, 603)) + 7 * smooth(9, -1, d) + 0.25 * fractalNoise2D(x, y, 6, 0.9, fp, 604, 6); };
const LCUT: Cut = { ...GCUT, seed: 600, bed: 3.8, back: 1.6, ragged: 5.0, worn: 0.16, open: 0.09, rough: 0.05, outline: (x, y, z) => Math.max((lFront(x) + 0.17 * z - y) * 0.97, z - 38 - 9 * noise2D(x / 24, 3, 605) - 3 * noise2D(x / 7, y / 9, 606)) };
const LHEAP: Heap = { ...GHEAP, seed: 610, sizes: [3.0, 1.4, 0.6], ground: (x, y) => lFloor(x, y, 0.5), cover: (x, y, k) => { const d = lFront(x) - y; return [0.4, 0.5, 0.5][k]! * smooth(13, 6, d) + [0, 0.05, 0.22][k]! * smooth(-18, -21, y); } };
const LAKE = (wave: number, cam: Partial<Cam> = {}): Land => wall({ cut: LCUT, rock: { ...GRAN, lichen: 0.3 } as Rock, big: 1.6, ground: lFloor, floor: (Q, S) => { rubble(ROCK.granite!, 0.12, 0.85, 0.8, 0.5, Q, S, 611, SOIL.grey); S.wet = smooth(0.12, 0.0, Q.at); if (Q.z > 1.5) { turf(blend({ grass: 0.6, dryGrass: 0.4 }), 0.1, Q, reset(B), 612); lay(S, B, 0.8 * smooth(-0.6, 0.4, fractalNoise2D(Q.x, Q.y, 5, 0.5, Q.fp, 613, 6)), true); } }, heap: LHEAP, roof: (_x, y) => (y > 34 ? 56 : -1e9), more: (Q, S, on) => { if (on === 'stone') S.wet = smooth(0.15, 0.02, Q.at); } }, { sky: AIR, sun: [24, 218], cam: { x: 0, y: -26, up: 2.4, yaw: 88, pitch: 5, fov: 60, ...cam }, c0: 0.006, water: { milk: 0.012, fine: 1, tea: 0.05, rough: 0, wave, flat: 0, level: () => 0 } });

const iMid = (y: number) => 1.6 * noise2D(y / 13, 1, 621), iWide = (y: number, z: number) => 2.6 + 0.6 * noise2D(y / 7, 2, 622) - 0.05 * (z - 1.4) ** 2;
const scoop = (x: number, y: number, z: number) => { const L = 0.62; let b = 9; for (let q = 0; q < 2; q++) { const l = L * (q ? 0.5 : 1), X = x / l + q * 3, Y = y / (1.35 * l), Z = z / l, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z); for (let c = -1; c < 2; c++) for (let e = -1; e < 2; e++) for (let a = -1; a < 2; a++) { const h = hash(hash(i + a, j + e, 623 + q), k + c, 3), u = X - i - a - bit(h, 0), v = Y - j - e - bit(h, 10), w = Z - k - c - bit(h, 20), d = u * u + v * v + w * w; if (d < b) b = d; } } return 0.16 * Math.min(b, 0.8); };
const ICECAVE: Land = { sky: AIR, sun: [30, 60], cam: { x: 0.1, y: 0, up: 1.6, yaw: 90, pitch: 4, fov: 72 }, c0: 0.004, K: 14, exposure: 2, roof: () => 9, base: (x, y, fp) => 0.05 * fractalNoise2D(x, y, 2, 0.8, fp, 624, 5) + 0.01 * y,
  solid: (x, y, z, g) => { const X = x - iMid(y), r = Math.hypot(X / 1.12, Math.max(z - 0.9, 0) * 1.05), d = iWide(y, z) - r, roofed = Math.max(d, z - 7.5 - 0.5 * noise2D(x / 4, y / 4, 625), y - 17 - 1.5 * noise2D(x / 3, z / 3, 626)); return Math.min(g, roofed < 1 ? roofed * 0.8 - 0.8 * scoop(x, y, z) + 0.06 : roofed * 0.8); },
  matter: (Q, S) => { if (!Q.solid) { rubble(ROCK.basalt!, 0.14, 0.7, 0.4, 0.55, Q, S, 627, SOIL.grey); S.wet = 0.7 * smooth(-0.4, 0.4, noise2D(Q.x / 0.9, Q.y / 0.9, 628)); return; } iceSkin(Q, S, 630);   const v = scoop(Q.x, Q.y, Q.at); S.day = Math.max(3.5, 8.6 + 0.12 * (15 - Q.y) + 1.1 * noise3D(Q.x / 3.6, Q.y / 6, Q.at / 3.6, 629) - 0.35 * Q.at - 22 * v); } };
export function iceSkin(Q: Site, S: Out, s: number): void { const { x, y, fp } = Q, z = Q.at, a = fractalNoise3D(x, y, z, 1.6, 0.6, fp, s, 5), b = z + 0.35 * x + 0.12 * noise3D(x / 2, y / 2, z / 2, s + 1), clear = sat(0.62 + 0.3 * a), band = smooth(0.12, 0.0, Math.abs(((b / 0.9) % 1 + 1) % 1 - 0.5 + 0.2 * noise3D(x / 3, y / 3, z / 3, s + 3))) * smooth(-0.2, 0.8, noise3D(x / 2.4, y / 2.4, z / 1.1, s + 2)); tint(S, [mix(0.55, 0.10, clear), mix(0.68, 0.36, clear), mix(0.76, 0.52, clear)]); over(S, SOIL.grey, 0.30 * band); S.a = 0.10 + 0.12 * (1 - clear); S.f0 = 0.018; S.soft = 0.8; S.h = 0.004 * fractalNoise3D(x, y, z, 0.12, 0.8, fp, s + 4, 4); }

export const SAMPLES: [string, (Q: Site, S: Out) => void][] = [
  ['dry dust', (_, S) => { tint(S, SOIL.dust); S.a = 1; }], ['dry basalt', (Q, S) => rock(DARKR, Q, S, 641, 0.3)], ['wet basalt', (Q, S) => { rock(DARKR, Q, S, 641, 0.3); S.wet = 1; }],
  ['polished granite', (Q, S) => { rock(GRAN, Q, S, 642, 0.3); S.h = 0; S.a = 0.03; S.f0 = 0.045; S.lost = 0; }], ['obsidian', (Q, S) => { rock(ROCK.obsidian!, Q, S, 643, 0.5); }],
  ['blue ice', (Q, S) => { iceSkin(Q, S, 644); S.h *= 0.4; }], ['metal meteorite', (Q, S) => { const m = 0.55 + 0.04 * noise3D(Q.x / 0.02, Q.y / 0.02, Q.at / 0.02, 645); tint(S, [0.60 * m / 0.55, 0.565 * m / 0.55, 0.52 * m / 0.55]); S.metal = 1; S.a = 0.22 + 0.10 * sat(noise3D(x3(Q), Q.y / 0.05, Q.at / 0.05, 646)); cell2D(Q.x / 0.07, (Q.y + Q.at) / 0.07, 647, 0.9); S.h = -0.010 * smooth(0.5, 0.0, CELL_SAMPLE.d1); }], ['mirror', (_, S) => { tint(S, [0.95, 0.95, 0.95]); S.metal = 1; S.a = 0.02; }], ['chalk', (_, S) => { tint(S, blend({ chalk: 1 })); S.a = 1; }],
]; const x3 = (Q: Site) => Q.x / 0.05;
const BALLS: Land = { sky: AIR, sun: [32, 225], cam: { x: 0, y: -3.0, up: 0.8, yaw: 90, pitch: -6, fov: 60 }, c0: 0.0012, K: 16, roof: (_, y) => (Math.abs(y) < 0.5 ? 0.36 : -1e9), base: (x, y, fp) => 0.01 * fractalNoise2D(x, y, 1, 0.8, fp, 648, 4) + 90 * smooth(400, 1500, y) * sat(0.4 + noise2D(x / 300, y / 300, 649)),
  solid: (x, y, z, g) => { const i = Math.max(-4, Math.min(4, Math.round(x / 0.34))); return Math.min(g, Math.hypot(x - i * 0.34, y, z - 0.155) - 0.15); }, matter: (Q, S) => { if (Q.solid) SAMPLES[Math.max(0, Math.min(8, Math.round(Q.x / 0.34) + 4))]![1](Q, S); else if (Q.z > 3) earth(SOIL.brown, 0.05, Q, S, 650); else sand(SOIL.pale, Q, S, 651, 0.7, 0.05, 0.5); } };

const moving = (L: Land, path: (t: number) => Cam): Land => { const { c0, K, ...rest } = L; void c0; void K; return { ...rest, path }; };
const CLIPS = {
    columns: () => moving(causeway({}, { sun: [38, 330] }), t => ({ x: -2.7 + 0.25 * t, y: 3.4 + 1.7 * t, up: 4.2, yaw: 186 - 8 * t, pitch: 3, fov: 62 })),
  lake: () => moving(LAKE(0.012), t => ({ x: -7 + 14 * t, y: -26, up: 2.4, yaw: 88, pitch: 4, fov: 60 })),
    back: () => moving(LAKE(0.012), t => { const d = 10 ** (3 * t); return { x: 3, y: lFront(3) - 0.5 - d, up: 1.6 + 0.06 * d, yaw: 90, pitch: 6 * (1 - t) - 1.5 * t, fov: 60 }; }),
};
const one = (L: Land | (() => Land)): Entry => ({ make: typeof L === 'function' ? L : () => L });
export const LANDS: Record<string, Entry> = {
  causeway: WET['column-coast']!, 'causeway-near': one(() => causeway({ x: -2.7, y: 4.6, up: 4.2, yaw: 186, pitch: 3, fov: 62 }, { c0: 0.0015, sun: [38, 330] })), 'causeway-over': one(() => causeway({}, { sky: OVER, exposure: 0.9 })), 'causeway-high': one(() => causeway({}, { sun: [58, 40] })),
  'slot-canyon': DRY['slot-canyon']!, 'sea-cliff': WET['chalk-coast']!, granite: one(GRANITE()), 'granite-over': one(GRANITE({}, OVER, [50, 200])), 'granite-high': one(GRANITE({}, AIR, [62, 230])), 'granite-two-suns': one(GRANITE({}, { kind: 'air', suns: [{ el: 9, az: 300, power: 0.55, star: um => Math.exp(14388 / 0.55 * (1 / 3300 - 1 / 5772)) * Math.exp(-14388 / um * (1 / 3300 - 1 / 5772)), size: 0.012 }] }, [30, 215])), sandstone: one(SANDSTONE()), 'sandstone-over': one(SANDSTONE({}, OVER, [50, 200])), scree: one(SCREE()), 'wet-dry': one(WETDRY), 'ice-cave': one(ICECAVE), 'lake-still': one(LAKE(0.0004)), 'lake-ripple': one(LAKE(0.012)), balls: one(BALLS), 'clip-columns': one(CLIPS.columns), 'clip-lake': one(CLIPS.lake), 'clip-back': one(CLIPS.back),
};
