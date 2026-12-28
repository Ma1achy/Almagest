import { expect, it } from 'vitest';
import { branch } from '../../../../../src/kinds/life/microscopic/branch';
import { address, goal } from '../../../../../src/kinds/life/microscopic/sand';
import { sandAt, sandNamed } from '../../../../../src/kinds/life/microscopic/sand';
import { marsSpin, shipItem } from '../../../../../src/kinds/built/space-ship/world';
import { work } from '../../../../../src/kinds/built/space-ship/work';
import { readAir } from '../../../../../src/kinds/land/planet/data';
import { waves } from '../../../../../src/kinds/land/planet/giants/wave';
import { packWaves } from '../../../../../src/kinds/land/planet/giants/pack';
import { workerFaults } from '../../../../../src/core/workers/spawn';

it('declines a missing shoot or quartz grain without inventing an address', () => {
  expect(branch({ highM: 1000 })).toEqual({ ok: false, error: { kind: 'shoot', highM: 1000 } });
  const bed = { seed: 51, share: [0, 1, 0, 0, 0, 0] } as const;
  const refusal = { ok: false, error: { kind: 'quartz', seed: 51 } };
  expect(goal(bed)).toEqual(refusal);
  expect(address(bed)).toEqual(refusal);
  expect(sandAt('test', [0, 0, 1], bed)).toEqual(refusal);
  for (let i = 0; i < 2; i++) expect(sandNamed('test', bed, 100, 'sand@0.0.0.0.1000.0.0.0.0')).toBeNull();
  expect(workerFaults.filter(message => message.includes('No quartz'))).toHaveLength(1);
});

it('reports one infeasible drive without building or placing a ship', () => {
  const ship = { ...marsSpin(), speed: 1e7 };
  expect(work(ship)).toEqual({ ok: false, error: { kind: 'drive', speedMs: ship.speed, burnDays: ship.burnDays } });
  for (let i = 0; i < 2; i++) expect(shipItem(i, { frame: 'test', offset: [0, 0, 0], turn: [0, 0, 0, 1] }, ship)).toBeNull();
  expect(workerFaults.filter(message => message.includes('10000000 m/s'))).toHaveLength(1);
});

it('checks the air table header and length before reading its planes', () => {
  expect(readAir(new ArrayBuffer(3))).toMatchObject({ error: { kind: 'air-table', bytes: 3 } });
  expect(readAir(Float32Array.of(9, 2, 2, 2, 2, 2, 0).buffer)).toMatchObject({ error: { kind: 'wavelengths', count: 9 } });
  expect(readAir(Float32Array.of(10, 2, 2, 2, 2, 2, 0).buffer)).toMatchObject({ error: { kind: 'air-table', bytes: 28 } });
});

it('returns the unencodable wave before publishing a partial piece', async () => {
  const n = 64;
  expect(waves(new Float32Array(n * n).fill(1e8), n, n, 1)).toMatchObject({ error: { kind: 'wave', step: 1 } });
  const piece = { nx: n, ny: n, planes: 1, cloud: 1, dye: 1, low: 0, high: 1, km: 1, radiusKm: 1, steps: 1e-9, axes: new Float32Array(9), data: new Uint8Array(n * n).fill(255) };
  expect(await packWaves(piece)).toMatchObject({ error: { kind: 'wave' } });
});
