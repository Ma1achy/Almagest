import { expect, it } from 'vitest';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { PRESETS } from '../../src/photometric/procedural';
import { youngFace, youngPolar, youngSources } from '../../src/photometric/volume/young-map';

const place = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0] as [number, number, number], tidal: false };

it('keeps the light and the places of the associations on both maps', () => {
  const { splats } = generateProceduralSplats(PRESETS.spiral!), count = splats.length / 16;
  const rows = youngSources(splats, count, 0, 1, place);
  expect(rows.length / 5).toBeGreaterThan(100);
  const own = [0, 0, 0, 0, 0, 0];   // light, x, y of each spectrum
  for (let i = 0; i < rows.length; i += 5) for (const c of [0, 1]) {
    own[c]! += rows[i + 3 + c]!; own[2 + c]! += rows[i + 3 + c]! * rows[i]!; own[4 + c]! += rows[i + 3 + c]! * rows[i + 1]!;
  }
  expect(own[0]).toBeCloseTo(1, 4);
  expect(own[1]).toBeCloseTo(1, 4);
  const n = 256, half = 8, face = youngFace(rows, n, half), t = 2 * half / n, sum = [0, 0, 0, 0, 0, 0];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (const c of [0, 1]) {
    const v = face[2 * (j * n + i) + c]! * t * t;
    sum[c]! += v; sum[2 + c]! += v * ((i + .5) * t - half); sum[4 + c]! += v * ((j + .5) * t - half);
  }
  sum.forEach((v, k) => expect(Math.abs(v - own[k]!), `face ${k}`).toBeLessThan(.003));
  const na = 256, nr = 128, r0 = .0106, ln = 7.2154, polar = youngPolar(rows, na, nr, r0, ln), ring = [0, 0];
  for (let j = 0; j < nr; j++) for (let i = 0; i < na; i++) for (const c of [0, 1])
    ring[c]! += polar[2 * (j * na + i) + c]! * r0 ** 2 * (Math.exp(2 * ln * (j + 1) / nr) - Math.exp(2 * ln * j / nr)) / 2 * 2 * Math.PI / na;
  expect(ring[0]).toBeCloseTo(1, 3);
  expect(ring[1]).toBeCloseTo(1, 3);
});
