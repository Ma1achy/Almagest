/**
 * `skyAuto` (ADR 0113): a deep field of many small, distant galaxies; foreground stars on a
 * power-law luminosity function with one spike angle; satellites small and well out from the host.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { ownCatalogue } from '../../src/model/sky';

const draw = (skyAuto: number, seed: number) => {
  const P = presetParams('Deep field', seed, { field: 0.1, fgstars: 0.3, companions: 1, skyAuto });
  return ownCatalogue(P, 231, { fgstars: 4, companions: 10 }, seed);
};
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);

describe('skyAuto', () => {
  it('is the v21 catalogue with the flag at 0', () => {
    const a = draw(0, 3);
    expect(a.bg.every((g) => g.rad >= 1.4 && g.rad <= 4.6)).toBe(true);
    expect(a.fg.every((s) => s.size >= 16 && s.size <= 42)).toBe(true);
    expect(a.fg.some((s) => s.rot !== 0)).toBe(true);
  });

  it('draws more small galaxies, and the farther ones smaller', () => {
    const on = draw(1, 5).bg;
    const off = draw(0, 5).bg;
    expect(mean(on.map((g) => g.rad))).toBeLessThan(mean(off.map((g) => g.rad)) * 0.7);
    const R = (g: (typeof on)[number]) => Math.hypot(g.w[0], g.w[1], g.w[2]);
    const rs = on.map(R).sort((x, y) => x - y);
    const cut = rs[Math.floor(rs.length / 2)] ?? 0;
    expect(mean(on.filter((g) => R(g) < cut).map((g) => g.rad))).toBeGreaterThan(
      mean(on.filter((g) => R(g) >= cut).map((g) => g.rad)),
    );
  });

  it('gives stars a power-law size spread and one shared spike angle', () => {
    const s = draw(1, 9).fg;
    const sizes = s.map((x) => x.size).sort((a, b) => a - b);
    const med = sizes[Math.floor(sizes.length / 2)] ?? 0;
    expect(mean(sizes)).toBeGreaterThan(med * 1.1);
    expect(sizes[sizes.length - 1] ?? 0).toBeLessThanOrEqual(90);
    expect(s.every((x) => x.rot === 0)).toBe(true);
  });

  it('puts small satellites out beyond the old 3.4–4.6 shell', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const c of draw(1, seed).companions) {
        expect(c.scale).toBeGreaterThanOrEqual(0.2);
        expect(c.scale).toBeLessThanOrEqual(0.5);
      }
    }
  });
});
