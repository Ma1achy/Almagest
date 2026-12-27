/** The rock as the old camera saw it: rays of the pictures `arch` and `hoodoos` through the old maker's own solid (fixture: way and distance, -1 where it met none), against the triangles that stand in the engine. A share of the 200 rays a picture with which it was proven on 25 December: there 1 parted at the arch and 8 at the pillars, whose outlines are rough. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { EAST, NORTH, PLACE } from '../../../../src/makers/land/landforms/scene';
import { siteMaker } from '../../../../src/makers/land/site';
import { PAINT_UM } from '../../../../src/kinds/planet/land/page/paint';
import { SIDE, WORDS, columnAt, mesh } from '../../../../src/kinds/hanging-rock/index';

type V = [number, number, number];
const old = JSON.parse(readFileSync(new URL('../../../fixtures/land-makers/hanging.json', import.meta.url), 'utf8')) as { id: string; eye: V; rate: number; rays: [number, number, number, number][] }[], dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
it.each(old)('$id: each ray meets the rock where it did', async ({ id, eye, rays }) => {
  const q = siteMaker(id, PAINT_UM), R = q.hangs!.R, flat = (v: readonly number[]): V => [dot(v, EAST), dot(v, NORTH), dot(v, PLACE)], o = flat(eye); o[2] -= R;
  const cut = new Map<string, { p: Float32Array; index: Uint32Array } | null>(), column = (i: number, j: number) => {
    const k = `${i} ${j}`; let m = cut.get(k); if (m !== undefined) return m;
    const c = columnAt(id, i, j); if (!c) { cut.set(k, null); return null; }
    const made = mesh(c, 48), f = new Float32Array(made.words.buffer), n = f.length / WORDS, p = new Float32Array(3 * n), mid = [(c.i + 0.5) * c.side, (c.j + 0.5) * c.side, (c.low + c.high) / 2]; for (let v = 0; v < n; v++) for (let a = 0; a < 3; a++) p[3 * v + a] = f[v * WORDS + a]! + mid[a]!;
    cut.set(k, m = { p, index: made.index }); return m;
  };
  /** Nearest triangle on the way, up to `far`. */
  const meet = (d: V, far: number): number => {
    let best = Infinity; const seen = new Set<string>();
    for (let t = 0; t < far; t += 4) {
      const x = Math.floor((o[0] + d[0] * t) / SIDE), y = Math.floor((o[1] + d[1] * t) / SIDE), k = `${x} ${y}`; if (best < t - SIDE) break; if (seen.has(k)) continue; seen.add(k); const m = column(x, y); if (!m) continue;
      const { p, index } = m;
      for (let i = 0; i < index.length; i += 3) {
        const a = 3 * index[i]!, b = 3 * index[i + 1]!, c = 3 * index[i + 2]!, e: V = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], g: V = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!], h: V = [d[1] * g[2] - d[2] * g[1], d[2] * g[0] - d[0] * g[2], d[0] * g[1] - d[1] * g[0]], det = dot(e, h); if (Math.abs(det) < 1e-12) continue;
        const s: V = [o[0] - p[a]!, o[1] - p[a + 1]!, o[2] - p[a + 2]!], u = dot(s, h) / det; if (u < 0 || u > 1) continue;
        const w: V = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], v = dot(d, w) / det; if (v < 0 || u + v > 1) continue; const r = dot(g, w) / det; if (r > 0.05 && r < best) best = r;
      }
    }
    return best;
  };
  let part = 0; const off: number[] = [];
  for (const [x, y, z, t] of rays) {
    // The runner wants to hear from a long test now and then.
    await new Promise(r => setTimeout(r)); const d = flat([x, y, z]);
    if (t < 0) { // It met none: neither may the triangles, before the ground is reached.
      let far = 0; while (far < 400 && o[2] + d[2] * far > q.height(o[0] + d[0] * far, o[1] + d[1] * far, 0.5)) far += 2;
      if (meet(d, far) < far - 3) part++; continue;
    }
    const r = meet(d, t + 30); if (Math.abs(r - t) < 0.02 * t + 0.6) off.push(Math.abs(r - t)); else part++;
  }
  off.sort((a, b) => a - b); console.log(id, rays.length, 'rays,', off.length, 'on rock in both; distance off, m: middle', off[off.length >> 1]!.toFixed(3), 'nine of ten', off[Math.floor(0.9 * off.length)]!.toFixed(3), '; rays that part', part);
  expect(off[off.length >> 1]!).toBeLessThan(0.15); expect(part / rays.length).toBeLessThan(0.1);
}, 900000);
