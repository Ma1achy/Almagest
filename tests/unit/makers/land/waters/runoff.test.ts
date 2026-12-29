import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { runoffAt, type RiverRouting } from '../../../../../src/makers/land/waters/rivers/runoff';
import { riverSpeedMS } from '../../../../../src/makers/land/waters/rivers/inland';
import { steps } from '../../../../../src/universe/time/clock';

it('delivers rain after it has travelled downstream through the surveyed catchment', () => {
  const radiusM = 6_371_000;
  const separationRad = 0.01;
  const runoffM3S = 180;
  const routing: RiverRouting = {
    cellM: radiusM * separationRad,
    downstream: Int32Array.of(1, 2, -1),
    directions: Float32Array.of(Math.cos(separationRad), Math.sin(separationRad), 0, 1, 0, 0, 0, -1, 0),
    reachStarts: Uint32Array.of(1),
    runoffM3S: Float64Array.of(runoffM3S, 0, 0),
    meanDischargeM3S: Float64Array.of(runoffM3S, 0.8 * runoffM3S, 0.8 * runoffM3S),
    throughShare: Float64Array.of(0.8, 1, 1),
  };
  const arrival = steps(radiusM * separationRad / riverSpeedMS(runoffM3S));
  const rainAt = (_: unknown, time: bigint) => succeeded({ rainToNormal: Math.abs(Number(time - steps(1))) <= Number(steps(2)) ? 3 : 0 });
  expect(runoffAt(routing, radiusM, 0, 0, 0n, rainAt)).toMatchObject({ ok: true, value: { runoffM3S: 0 } });
  expect(runoffAt(routing, radiusM, 0, 0, arrival, rainAt)).toMatchObject({ ok: true, value: { runoffM3S: 432 } });
  expect(runoffAt(routing, radiusM, 0, 0, arrival + steps(600), rainAt)).toMatchObject({ ok: true, value: { runoffM3S: 0 } });
});

it('adds the dated lake release once, at the outlet, after its remaining trip to the river', () => {
  const radiusM = 1000, q = 180, rad = 0.01;
  const routing: RiverRouting = {
    cellM: radiusM * rad,
    downstream: Int32Array.of(1, 2, 3, -1),
    directions: Float32Array.of(Math.cos(rad), Math.sin(rad), 0, 1, 0, 0, Math.cos(rad), -Math.sin(rad), 0, 0, -1, 0),
    reachStarts: Uint32Array.of(2),
    runoffM3S: Float64Array.of(q, q, 2, 0),
    meanDischargeM3S: Float64Array.of(q, 2 * q, 2 * q, 2 * q),
    throughShare: Float64Array.of(1, 0.8, 1, 1),
    submerged: Uint8Array.of(1, 2, 0, 0),
  };
  const now = steps(100), atOutlet: { cell: number; moment: bigint }[] = [];
  const rain = () => succeeded({ rainToNormal: 1 });
  const found = runoffAt(routing, radiusM, 0, 0, now, rain, (cell, moment) => {
    atOutlet.push({ cell, moment });
    return succeeded({ releaseM3S: 40 });
  });
  expect(found).toMatchObject({ ok: true, value: { runoffM3S: 34, upstreamCells: 2 } });
  expect(atOutlet).toHaveLength(1);
  expect(atOutlet[0]!.cell).toBe(1);
  const travel = steps(radiusM * rad / riverSpeedMS(2 * q));
  expect(Number(atOutlet[0]!.moment - (now - travel))).toBeCloseTo(0, -4);
  expect(runoffAt(routing, radiusM, 0, 0, now, rain))
    .toMatchObject({ ok: false, error: { kind: 'part-not-in-yet', what: 'dated release through lake storage' } });
});
