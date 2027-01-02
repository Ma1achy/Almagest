// source: tools/measure/lens/truth/truth_path.py, double precision reference rays
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DENSE, FAST, TRUE, pathGroup, pathHole, trace, type Vector3 } from '../../../../../../../src/engine/simulate/light/lens/path';

interface Scene { name: string; eye: Vector3; holes: number[][]; group?: number; rays: number[][] }
const scenes = JSON.parse(readFileSync(new URL('./index.json', import.meta.url), 'utf8')) as Scene[];
export const holesOf = (s: Scene) => { const h = s.holes.map(q => pathHole(q.slice(0, 3) as Vector3, q[3]!, q.slice(4, 7) as Vector3));
return s.group ? pathGroup(h, s.group) : h; };
describe('bent path', () => {
  it.each([DENSE, TRUE])('keeps a distant flyby outside the Kerr sphere (%o)', options => {
    const direction: Vector3 = [0, 0, 1];
    const offset = 1000;
    const distance = 1e12;
    const atHole: Vector3 = [0, 0, 0];
    const atEye: Vector3 = [-offset, 0, distance];
    const fromHoleFrame = trace([offset, 0, -distance], direction, [pathHole(atHole, 1)], options);
    const fromEyeFrame = trace([0, 0, 0], direction, [pathHole(atEye, 1)], options);

    for (const path of [fromHoleFrame, fromEyeFrame]) {
      expect(path.captured).toBe(false);
      expect(path.steps).toBe(0);
      expect(path.legs).toHaveLength(2);
      expect(path.legs.at(-1)?.d[0]).toBeCloseTo(-0.004, 4);
    }
    expect(fromHoleFrame.legs.at(-1)?.d).toEqual(fromEyeFrame.legs.at(-1)?.d);
  });

  for (const s of scenes) it(`${s.name}: the old program's rays to 1e-9 rad`, () => {
    const L = holesOf(s); let worst = 0, off = 0, fell = 0;
    for (const r of s.rays) {
      const t = trace(s.eye, r.slice(0, 3) as Vector3, L, FAST);
      const expected = r[3] !== 0 ? 'escaped' : s.group ? 'undecided' : 'captured';
      expect(t.end).toBe(expected);
      if (t.end !== 'escaped') { fell++; continue; }
      const e = t.legs[t.legs.length - 1]!,
        size = Math.hypot(...r.slice(4, 7));
      worst = Math.max(worst, Math.hypot(...e.d.map((v, i) => v - r[7 + i]!)));
      off = Math.max(off, Math.hypot(...e.x.map((v, i) => v - r[4 + i]!)) / size);
    }
    expect(fell).toBeLessThan(s.rays.length); expect(worst).toBeLessThan(1e-9); expect(off).toBeLessThan(1e-9);
  });
});
