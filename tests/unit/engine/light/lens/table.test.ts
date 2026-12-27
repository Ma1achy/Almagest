import { describe, expect, it } from 'vitest';
import { paths } from '../../../../../src/engine/light/lens/path/paths';
import { RayTable } from '../../../../../src/engine/light/lens/mass/table';

const table = (r: number) => new RayTable(Float32Array.from(paths(r, 256, 128).all), r);
describe('single stars behind a hole', () => {
  it('stand and shine as a weak lens has them, far from the hole', () => {
    // Angles in units of the ring's radius 2 / sqrt(r), for a star far behind: (u +- sqrt(u^2 + 4)) / 2, and the light of both (u^2 + 2) / (u sqrt(u^2 + 4)).
    const r = 1e6, all = table(r), ring = 2 / Math.sqrt(r);
    for (const u of [.3, 1, 2, 5]) { const [a, b] = all.images(Math.PI - u * ring), q = Math.sqrt(u * u + 4); expect(a.turn / ring / ((u + q) / 2), `${u}`).toBeCloseTo(1, 1); expect(b.turn / ring / ((q - u) / 2)).toBeCloseTo(1, 1); expect((a.gain + b.gain) / ((u * u + 2) / (u * q))).toBeCloseTo(1, 1); }
  });
  it('stand where the bent sky shows their direction: one law for both', () => {
    for (const r of [60, 75, 1000]) { const all = table(r); for (const round of [.3, 1, 2, 3]) for (const [i, im] of all.images(round).entries()) { if (!im.gain) continue; expect(all.round(im.turn)!, `${r} ${round} ${i}`).toBeCloseTo(i ? 2 * Math.PI - round : round, 3); } }
  });
  it('neither make nor lose light over the whole sky: what the sky gives to the first image it has', () => {
    // The first image of all directions covers the sky but for a disc round the hole; its gain is how far each piece is spread.
    const r = 1000, all = table(r), n = 4000; let seen = 0; for (let i = 0; i < n; i++) { const a = Math.PI * (i + .5) / n; seen += all.images(a)[0].gain * Math.sin(a) * Math.PI / n / 2; }
    const inner = all.images(Math.PI - 1e-4)[0].turn; expect(seen / ((1 + Math.cos(inner)) / 2)).toBeCloseTo(1, 2);
  });
  it('are left alone by a hole that is far aside, and never blow up', () => {
    const r = 1e6, all = table(r), [a] = all.images(Math.PI - .5); expect(a.turn).toBeCloseTo(.5, 4); expect(a.gain).toBeCloseTo(1, 2);
    for (const x of [0, 1e-9, Math.PI, Math.PI - 1e-9]) for (const im of table(75).images(x)) { expect(Number.isFinite(im.gain)).toBe(true); expect(im.gain).toBeLessThanOrEqual(300); }
  });
});
