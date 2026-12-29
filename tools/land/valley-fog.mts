/**
 * Bakes src/land-makers/one-world/valley-fog.json: the level top of the cold air pooled round the home coast (one-world/pool.ts), from the home world's own ground.
 * node --import <a hook that resolves the engine's imports> --experimental-transform-types tools/land/valley-fog.mts OUT.json
 * As the old program had it (one-world/world, valley.rec and ground.rs `pool`): 512 nodes over 120 km, 230 m deep, lowest ground within 5 km. It is smooth, so fewer nodes are kept.
 */
import { writeFileSync } from 'node:fs';
import { EAST, NORTH, SITE } from '../../src/land-makers/one-world/ground.ts';
import { poolOf, topAt } from '../../src/land-makers/one-world/pool.ts';
import { CELLS, faceOf, texelM } from '../../src/photometric/body/land/cube.ts';
import { madeHeights } from '../../src/photometric/body/land/made-page.ts';
import { madeWorld, onOld } from '../../src/photometric/body/land/made.ts';
const R = 6.371e6, N = 512, STEP = 12e4 / N, KEPT = 96, DEPTH = 230, K = 0.026, REACH = 5000, m = madeWorld('home', R), SIDE = 64, tiles = new Map<string, Float64Array>();
let level = 0; while (texelM(R, level) > STEP) level++;
const node = (f: number, x: number, y: number) => { const i = Math.floor(x / SIDE), j = Math.floor(y / SIDE), key = `${f} ${i} ${j}`; let t = tiles.get(key); if (!t) tiles.set(key, t = Float64Array.from(madeHeights(m, f, level, i * SIDE, j * SIDE, SIDE, SIDE).h)); return t[(y - j * SIDE) * SIDE + x - i * SIDE]!; };
const ground = (x: number, y: number) => {
  const l = Math.hypot(x, y) / R, k = l < 1e-12 ? 1 : Math.sin(l) / l, q = Math.cos(l), { face, u, v } = faceOf(onOld([0, 1, 2].map(i => SITE[i]! * q + (EAST[i]! * x + NORTH[i]! * y) / R * k) as [number, number, number])), half = CELLS / 2 * 2 ** level, X = (u + 1) * half, Y = (v + 1) * half, i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j;
  return (node(face, i, j) * (1 - a) + node(face, i + 1, j) * a) * (1 - b) + (node(face, i, j + 1) * (1 - a) + node(face, i + 1, j + 1) * a) * b;
};
const t0 = performance.now(), whole = poolOf(ground, N, STEP, DEPTH, K, REACH), step = 12e4 / KEPT, few = { n: KEPT, step, k: K, top: Float32Array.from({ length: KEPT * KEPT }, (_, q) => Math.round(topAt(whole, (q % KEPT + 0.5 - KEPT / 2) * step, (Math.floor(q / KEPT) + 0.5 - KEPT / 2) * step))) };
let worst = 0; for (let j = 8; j < N - 8; j++) for (let i = 8; i < N - 8; i++) worst = Math.max(worst, Math.abs(topAt(few, (i + 0.5 - N / 2) * STEP, (j + 0.5 - N / 2) * STEP) - whole.top[j * N + i]!));
writeFileSync(process.argv[2]!, JSON.stringify({ n: KEPT, step, depth: DEPTH, k: K, top: [...few.top] }) + '\n');
console.log(`level ${level}, ${((performance.now() - t0) / 1e3).toFixed(0)} s; the kept nodes are off the whole map by ${worst.toFixed(1)} m at worst; top ${Math.min(...few.top)} to ${Math.max(...few.top)} m; at the valley eye's place ${topAt(whole, 13500, 22600).toFixed(0)} m, where it looks ${topAt(whole, 12500, 29000).toFixed(0)} m, ground there ${ground(12500, 29000).toFixed(0)} m`);
