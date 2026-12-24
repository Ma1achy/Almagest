// Page worker for the tests: heights and ground colour from planet-surfaces' own code (SURF: that folder), packed as solid.ts wants them.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
const half = (() => { const f = new Float32Array(1), u = new Uint32Array(f.buffer); return (x: number) => { f[0] = x; const b = u[0]!, s = b >>> 16 & 0x8000, e = (b >>> 23 & 255) - 112, m = b & 0x7fffff; if (e >= 31) return s | 0x7bff; if (e <= 0) return e < -10 ? s : s | (m | 0x800000) >> (14 - e); return (s | e << 10 | m >> 13) + (m >> 12 & 1); }; })();
export interface Baker { bake: (keys: number[][]) => Promise<ArrayBuffer[]>; ms: () => number; close: () => void }
/** One page: header of 8 floats (face, level, i, j, mid, lo, hi, ms), 67 x 67 x 2 half floats, 67 x 67 x 4 bytes. */
if (!isMainThread) {
  const { surf, world, view } = workerData as { surf: string; world: string; view: unknown }; void view;
  const P = await import(`${surf}/pages.ts`), W = await import(`${surf}/worlds.ts`), R = await import(`${surf}/render.ts`), H = await import(`${surf}/height.ts`), core = await import(`${surf}/core.ts`), w = W.prepare(W.WORLDS[world]), N = P.STORE as number;
  const sc = new R.Scene({ world: w, eye: [w.R * 2, 0, 0], fwd: [-1, 0, 0], up: [0, 0, 1], fov: 1, sun: [1, 0, 0], width: 8, height: 8, spp: 1, time: 0, seed: 1, clouds: false, stars: false }), E = sc.lights[0].E as Float64Array, M = sc.M as Float64Array, n = E.length, ch = new Float64Array(H.CHANNELS), alb = new Float64Array(32);
  parentPort!.on('message', ([id, key]: [number, number[]]) => {
    const t0 = performance.now(), [f, l, i, j] = key as [number, number, number, number], g = P.bake(w, f, l, i, j), out = new ArrayBuffer(32 + N * N * 8), hd = new Float32Array(out, 0, 8), hi = new Uint16Array(out, 32, N * N * 2), lk = new Uint8Array(out, 32 + N * N * 4, N * N * 4), mid = (g.hi + g.lo) / 2, texel = P.texelAt(w, l);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const o = y * N + x, h = g.h[o]!; for (let k = 0; k < H.CHANNELS; k++) ch[k] = g.c[o * H.CHANNELS + k]!; let u = g.u0 + (x - 1) * g.step, v = g.v0 + (y - 1) * g.step; const q = u * u + v * v; if (q > 0.98) { const k = Math.sqrt(0.98 / q); u *= k; v *= k; }
      const X = Math.min(N - 2, Math.max(1, x)), Y = Math.min(N - 2, Math.max(1, y)), gx = (g.h[Y * N + X + 1]! - g.h[Y * N + X - 1]!) / (2 * texel), gy = (g.h[(Y + 1) * N + X]! - g.h[(Y - 1) * N + X]!) / (2 * texel), d = core.fromSector(f, u, v), p = core.scale(d, w.R + h);
      const k = sc.ground(p, d, h, Math.hypot(gx, gy), ch, texel, alb), s = [0, 0, 0]; for (let c = 0; c < 3; c++) for (let q2 = 0; q2 < n; q2++) s[c]! += M[c * n + q2]! * E[q2]! * alb[q2]!;
      hi[o * 2] = half(h - mid); hi[o * 2 + 1] = half(ch[H.C.slope]!); for (let c = 0; c < 3; c++) lk[o * 4 + c] = Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, s[c]!)))); lk[o * 4 + 3] = Math.round(255 * Math.min(1, k.rough / 0.5)); }
    hd.set([f, l, i, j, mid, g.lo, g.hi, performance.now() - t0]); parentPort!.postMessage([id, out], [out]);
  });
}
export function baker(surf: string, world: string, threads = 4): Baker {
  let next = 0, ms = 0; const wait = new Map<number, (b: ArrayBuffer) => void>(), W = Array.from({ length: threads }, () => { const w = new Worker(new URL(import.meta.url), { workerData: { surf, world } }); w.on('message', ([id, b]: [number, ArrayBuffer]) => { ms += new Float32Array(b, 0, 8)[7]!; wait.get(id)!(b); wait.delete(id); }); w.on('error', e => { throw e; }); return w; });
  return { bake: keys => Promise.all(keys.map(k => new Promise<ArrayBuffer>(ok => { const id = next++; wait.set(id, ok); W[id % threads]!.postMessage([id, k]); }))), ms: () => ms, close: () => W.forEach(w => w.terminate()) };
}
