import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { slopPlaces } from '../../../../../tools/checks/slop/index.mjs';
import { octDecode } from '../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/octa';
import { packShell, walkShell } from '../../../../../src/kinds/cosmos/remnant/reference';

it('holds the handwritten shell reference to the checks for ordinary source', () => {
  const file = 'src/kinds/cosmos/remnant/reference.ts';
  expect(slopPlaces(file, readFileSync(file, 'utf8'))).toEqual([]);
});

type V3 = readonly [number, number, number];
const waves = Array.from({ length: 48 }, (_, i) => ({ d: octDecode((i * 0.618) % 1, (i * 0.755) % 1), k: 1.5 * 1.08 ** i, p: 2.4 * i }));
const sum = (d: V3, a: (k: number) => number, s: number) => waves.reduce((q, w) => q + a(w.k) * Math.sin(w.k * (d[0] * w.d[0]! + d[1] * w.d[1]! + d[2] * w.d[2]!) + s * w.p), 0);
const shell = packShell(256, d => {
  const lit = Math.max(0, sum(d, k => k ** -0.5, 3) - 0.3);
  return { r: 1 + sum(d, k => 0.09 / k, 1), ha: lit, o3: Math.max(0, sum(d, k => k ** -0.5, 5) - 0.2) };
});
const v: V3 = [0.36, 0.48, 0.8], a: V3 = [0.8, -0.6, 0], b: V3 = [0.48, 0.64, -0.6];
function picture(R: number, px: number, split?: number) {
  const half = R * shell.max * 1.1 + 4 * px, n = Math.max(48, Math.ceil(2 * half / px)), h = 2 * half / n;
  let ha = 0, o3 = 0, knots = 0, fetches = 0, hit = 0, most = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * h - half, y = (j + 0.5) * h - half, o = [0, 1, 2].map(c => a[c]! * x + b[c]! * y - 5 * R * v[c]!) as unknown as V3;
    const parts = split === undefined ? walkShell(shell, R, o, v, px) : [...walkShell(shell, R, o, v, px, -1e9, split), ...walkShell(shell, R, o, v, px, split)];
    for (const s of parts) { ha += s.ha * h * h; o3 += s.o3 * h * h; knots += s.knots; }
    const f = parts.reduce((q, s) => q + s.fetches, 0); fetches += f; most = Math.max(most, f);
    if (parts.length) hit++;
  }
  return { ha, o3, knots: knots / hit, fetches: fetches / hit, most };
}

describe('a folded shell along a ray', () => {
  it('gives its whole light at every zoom', () => {
    const seen: string[] = [];
    for (const across of [150, 60, 25, 10, 4]) {
      const p = picture(1, 1 / across);
      seen.push(`${across} px: light ${p.ha.toFixed(4)} ${p.o3.toFixed(4)}, places ${p.knots.toFixed(1)}, reads ${p.fetches.toFixed(1)}, most ${p.most}`);
      expect(p.ha, `${across} px`).toBeGreaterThan(0.98); expect(p.ha, `${across} px`).toBeLessThan(1.02);
      expect(p.o3, `${across} px`).toBeGreaterThan(0.98); expect(p.o3, `${across} px`).toBeLessThan(1.02);
      expect(p.fetches, `${across} px`).toBeLessThan(40);
      expect(p.knots).toBeLessThanOrEqual(56);
    }
    console.info(seen.join('\n'));
  });
  it('keeps its light when nodes of the tree cut it', () => {
    for (const cut of [4.3, 5, 5.7]) expect(picture(1, 1 / 40, cut).ha).toBeCloseTo(1, 1.6);
  });
  it('puts the near and the far side at their own depths', () => {
    const lit = packShell(64, () => ({ r: 1, ha: 1, o3: 1 })), s = walkShell(lit, 2, [0.4, 0, -10], [0, 0, 1], 0.01);
    expect(s[0]!.t).toBeCloseTo(10 - Math.sqrt(4 - 0.16), 1); expect(s[1]!.t).toBeCloseTo(10 + Math.sqrt(4 - 0.16), 1);
    expect(s[0]!.ha).toBeCloseTo(s[1]!.ha, 3);
    // An even thin sphere: 1 / (4 pi R^2 cos) per side.
    expect(s[0]!.ha * 16 * Math.PI * Math.sqrt(1 - 0.04)).toBeCloseTo(1, 1.5);
  });
  it('shines most where it is seen edge-on', () => {
    const even = packShell(64, () => ({ r: 1, ha: 1, o3: 1 }));
    const at = (x: number) => walkShell(even, 1, [x, 0, -9], [0, 0, 1], 0.003).reduce((q, s) => q + s.ha, 0);
    expect(Math.max(...[0.985, 0.99, 0.995, 1].map(at)) / at(0)).toBeGreaterThan(8);
  });
});
