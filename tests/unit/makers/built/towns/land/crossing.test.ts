import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import { placeOn } from '../../../../../../src/makers/shared/laid/mesh';
import { crossingMesh, fitCrossing } from '../../../../../../src/makers/built/towns/settlements/crossing';
import type { CrossingWork } from '../../../../../../src/makers/built/settlements/routes';

const route = { id: 'road', points: [[-12, 3], [0, 3], [12, 3]], widthM: 4 } as const;
const work: CrossingWork = {
  id: 'road-bridge-1', kind: 'bridge', routeId: route.id, at: [0, 3], deckElevationM: 7, waterElevationM: 2,
  spanM: 12, builtYear: 10, why: 'A road crosses a stream.',
};

it('fits the arch to both banks and the river bed measured beneath it', () => {
  const read = fitCrossing(work, route, ([eastM]) => succeeded(eastM < 0 ? 5 : eastM > 0 ? 6 : 1));
  expect(read).toMatchObject({ ok: true, value: { frame: { originM: [-6, 3, 5], along: [1, 0] },
    spanM: 12, widthM: 4, bankRiseM: 1, bedM: -5, riseM: 1.5 } });
  if (!read.ok) return;
  const mesh = crossingMesh(read.value, 100, 0.5);
  const decks = [...mesh.copies].flatMap(copy => {
    const part = mesh.meshes[copy.mesh]!;
    return Array.from({ length: part.corners }, (_, i) => placeOn(copy.m, part.p[i * 3]!, part.p[i * 3 + 1]!, part.p[i * 3 + 2]!));
  });
  expect(decks.some(([x, , z]) => x === 0 && z === 0)).toBe(true);
  expect(decks.some(([x, , z]) => x === 12 && z === 1)).toBe(true);
  expect(decks.some(([x, , z]) => x === 6 && z === 2)).toBe(true);
});

it('leaves a bridge pending when a bank height is missing', () => {
  const missing = failed({ kind: 'part-not-in-yet', what: 'the east bank' });
  expect(fitCrossing(work, route, ([eastM]) => eastM > 0 ? missing : succeeded(1))).toEqual(missing);
});
