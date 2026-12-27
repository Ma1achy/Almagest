import { expect, it } from 'vitest';
import { behind, LEAST, withSecond } from '../../../../../src/engine/light/lens/second-images';
import { paths } from '../../../../../src/engine/light/lens/path/paths';
import { RayTable } from '../../../../../src/engine/light/lens/mass/table';

const r = 61, rays = new RayTable(Float32Array.from(paths(r, 256, 128).all), r), hole = [0, 0, r], ring = Math.sqrt(4 / r), star = (angle: number, far = 1e7) => [far * Math.sin(angle), 0, far * Math.cos(angle)];
it('knows a star behind the hole from one before it', () => { expect(behind([0, 0, r / 2], hole)).toBeNull(); expect(behind(star(.1), hole)!.round).toBeCloseTo(Math.PI - .1, 4); });
it('gives a star far behind the two images that weak bending gives, inside and outside the ring', () => {
  const s = star(.05), [a, b] = rays.images(behind(s, hole)!.round, 0), u = .05 / ring, root = Math.sqrt(u * u + 4);
  // Close to a ring this wide weak bending is only a guide: a tenth or two.
  expect(a.turn / (ring * (root + u) / 2)).toBeGreaterThan(.9); expect(a.turn / (ring * (root + u) / 2)).toBeLessThan(1.35); expect(b.turn).toBeLessThan(a.turn); expect(b.turn).toBeGreaterThan(rays.edge); expect(b.gain).toBeLessThan(a.gain);
});
it('takes the stars near the line through the hole, brightest images first, and leaves the rest', () => {
  const angles = [1.2, .02, .3, .1, 2.5], list = withSecond(angles.length, i => star(angles[i]!), hole, rays);
  expect(list.slice(0, 2)).toEqual([1, 3]); expect(list).not.toContain(4); const gain = (i: number) => rays.images(behind(star(angles[i]!), hole)!.round, 0)[1].gain; list.forEach(i => expect(gain(i)).toBeGreaterThan(LEAST)); angles.forEach((_, i) => { if (!list.includes(i) && angles[i]! < Math.PI / 2) expect(gain(i)).toBeLessThanOrEqual(LEAST); });
  expect(withSecond(5, i => star(angles[i]!, r / 2), hole, rays)).toEqual([]);
});
