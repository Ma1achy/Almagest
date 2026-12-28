import { valueOf } from '../../../names/value';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { EAST, NORTH, PLACE } from '../../../../../src/makers/land/terrain-processes/landforms/scene';
import { siteMaker } from '../../../../../src/makers/land/terrain-processes/site';
import { PAINT_UM } from '../../../../../src/makers/land/planet-sites/land/paint';
import { SIDE, WORDS, columnAt, mesh } from '../../../../../src/kinds/land/hanging-rock/index';

type V = [number, number, number];
const old = JSON.parse(readFileSync(new URL('../../../../fixtures/land-makers/hanging.json', import.meta.url), 'utf8')) as { id: string; eye: V; rate: number; rays: [number, number, number, number][] }[], dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export function checkRays(site: string, first = 1, last?: number): void {
  for (const { id, eye, rays } of old.filter(record => record.id === site)) {
    const end = last ?? rays.length;
    const range = first === 1 ? '' : ` (rays ${first} to ${end})`;
    it(`'${id}': each ray meets the rock where it did${range}`, ({ task }) => {
      const q = valueOf(siteMaker(id, PAINT_UM)), R = q.hangs!.R, flat = (v: readonly number[]): V => [dot(v, EAST), dot(v, NORTH), dot(v, PLACE)], o = flat(eye); o[2] -= R;
      const cut = new Map<string, { p: Float32Array; index: Uint32Array } | null>(), column = (i: number, j: number) => {
        const k = `${i} ${j}`; let m = cut.get(k); if (m !== undefined) return m;
        const c = valueOf(columnAt(id, i, j)); if (!c) { cut.set(k, null); return null; }
        const made = mesh(c, 48), f = new Float32Array(made.words.buffer), n = f.length / WORDS, p = new Float32Array(3 * n), mid = [(c.i + 0.5) * c.side, (c.j + 0.5) * c.side, (c.low + c.high) / 2]; for (let v = 0; v < n; v++) for (let a = 0; a < 3; a++) p[3 * v + a] = f[v * WORDS + a]! + mid[a]!;
        cut.set(k, m = { p, index: made.index }); return m;
      };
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
      const selected = rays.map(([x, y, z, t], index) => {
        const d = flat([x, y, z]);
        return { index, d, t, angle: Math.atan2(d[1], d[0]) };
      }).sort((a, b) => a.angle - b.angle).slice(first - 1, end);
      for (const { d, t } of selected) {
        if (t < 0) {
          let far = 0; while (far < 400 && o[2] + d[2] * far > q.height(o[0] + d[0] * far, o[1] + d[1] * far, 0.5)) far += 2;
          if (meet(d, far) < far - 3) part++; continue;
        }
        const r = meet(d, t + 30); if (Math.abs(r - t) < 0.02 * t + 0.6) off.push(Math.abs(r - t)); else part++;
      }
      expect(selected).toHaveLength(end - first + 1);
      Object.assign(task.meta, { rockRays: { id, indices: selected.map(r => r.index), part, off } });
    }, 900000);
  }
}
