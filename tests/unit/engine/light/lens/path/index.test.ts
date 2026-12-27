/** The bent path against the old lensing study's own program (tools/lens/truth_path.py): the same rays, the same fate, the same last leg. Both run in double precision. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FAST, pathGroup, pathHole, trace, type Vector3 } from '../../../../../../src/engine/light/lens/path';

interface Scene { name: string; eye: Vector3; holes: number[][]; group?: number; rays: number[][] }
const scenes = JSON.parse(readFileSync(new URL('./index.json', import.meta.url), 'utf8')) as Scene[];
export const holesOf = (s: Scene) => { const h = s.holes.map(q => pathHole(q.slice(0, 3) as Vector3, q[3]!, q.slice(4, 7) as Vector3)); return s.group ? pathGroup(h, s.group) : h; };
describe('bent path', () => {
  for (const s of scenes) it(`${s.name}: the old program's rays to 1e-9 rad`, () => {
    const L = holesOf(s); let worst = 0, off = 0, fell = 0;
    for (const r of s.rays) {
      const t = trace(s.eye, r.slice(0, 3) as Vector3, L, FAST); expect(t.captured).toBe(r[3] === 0); if (t.captured) { fell++; continue; }
      const e = t.legs[t.legs.length - 1]!, size = Math.hypot(...r.slice(4, 7)); worst = Math.max(worst, Math.hypot(...e.d.map((v, i) => v - r[7 + i]!))); off = Math.max(off, Math.hypot(...e.x.map((v, i) => v - r[4 + i]!)) / size);
    }
    expect(fell).toBeLessThan(s.rays.length); expect(worst).toBeLessThan(1e-9); expect(off).toBeLessThan(1e-9);
  });
});
