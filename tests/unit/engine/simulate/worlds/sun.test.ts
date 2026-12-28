import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { formSystem } from '../../../../../src/universe/systems/make';
import { stars, faceSeed, gravity } from '../../../../../src/universe/systems/record';
import { solveInside, insideInputFromBody, SOLAR_SYSTEM_PRESETS, insideAtDepth } from '../../../../../src/makers/cosmos/interiors/face';
import { buildFieldModel, surfaceFieldSampleAt } from '../../../../../src/makers/cosmos/magnetism/face';
import { steps } from '../../../../../src/universe/time/clock';
import { sunNow } from '../../../../../src/kinds/cosmos/star/sun/sunspots';
import { starField } from '../../../../../src/makers/cosmos/magnetism/star/law';
import { Lines } from '../../../../../src/makers/life/star-life/flight/field-lines';
import { KEPT_ARC_FIELD, surfaceMagneticFieldAt, keptSurfaceField } from '../../../../../src/makers/life/star-life/growth/surface-noise';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';

const hashOf = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

describe('One law of a star\'s field, and the old scene unmoved', () => {
  it('reads on a star the very poles its picture is drawn from', () => {
    let compared = 0;
    for (let seed = 1; seed < 40 && compared < 3; seed++) {
      const system = formSystem({ seed, mass: 1, age: 0.6, metals: 0 });
      const body = stars(system)[0]!;
      const solved = solveInside(insideInputFromBody(system, body));
      if (!solved.ok) continue;
      const model = buildFieldModel(solved.value, steps(5e6));
      if (!model.star || model.star.poles.length === 0) continue;
      const drawn = sunNow({ id: body.id, position: [0, 0, 0], radiusM: body.radius, temperatureK: body.temperature,
        star: { seed: faceSeed(system, body), gravity: gravity(body), day: Math.abs(body.day), axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, steps(5e6));
      expect(model.star.poles).toEqual(drawn.poles);
      expect(model.star.m).toEqual(drawn.m);
      const read = surfaceFieldSampleAt(solved.value, steps(5e6), [0.6, 0.64, 0.48])!.vectorT;
      const law = starField(model.star, [0.6, 0.64, 0.48]);
      for (const axis of [0, 1, 2]) expect(read[axis]!).toBeCloseTo(law[axis]! * 1e-4, 9);
      compared++;
    }
    expect(compared).toBe(3);
  });

  it('keeps the star life\'s arc bit for bit', () => {
    const tracer = new Lines(KEPT_ARC_FIELD), lines: unknown[] = [], values: unknown[] = [];
    for (let i = 0; i < 12; i++) {
      const azimuth = i * 0.7, point: Vector3 = [0.6 * Math.cos(azimuth), 0.6 * Math.sin(azimuth), 0.8];
      lines.push(tracer.line(point, 174));
      values.push(tracer.at([point[0] * 1.3, point[1] * 1.3, point[2] * 1.3]), surfaceMagneticFieldAt(keptSurfaceField(), point));
    }
    expect([hashOf(lines), hashOf(values)]).toEqual(['1ec9488705f7e585', '73580d6b26a61e78']);
  });

  it('takes a place and a date for a depth, and says that the answer is the same all round', () => {
    const solved = solveInside(SOLAR_SYSTEM_PRESETS.earth!);
    expect(solved.ok).toBe(true);
    if (!solved.ok) return;
    const here = insideAtDepth(solved.value, 1.2e6, { direction: [1, 0, 0], moment: 0n });
    const there = insideAtDepth(solved.value, 1.2e6, { direction: [0, 0.6, 0.8], moment: steps(3e7) });
    expect(there).toEqual(here);
    expect(here.ok && here.value.sameAllRound).toBe(true);
  });

  it('turns the field on the ground with the ground', () => {
    const solved = solveInside(SOLAR_SYSTEM_PRESETS.earth!);
    expect(solved.ok).toBe(true);
    if (!solved.ok) return;
    const direction: Vector3 = [0.6, 0.64, 0.48];
    const early = surfaceFieldSampleAt(solved.value, 0n, direction)!;
    const later = surfaceFieldSampleAt(solved.value, steps(solved.value.spinPeriodS * 1000.37), direction)!;
    for (const axis of [0, 1, 2]) expect(later.vectorT[axis]!).toBeCloseTo(early.vectorT[axis]!, 12);
  });
});
