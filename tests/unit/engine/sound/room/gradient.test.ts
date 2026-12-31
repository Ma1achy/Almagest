import { expect, it } from 'vitest';
import { AIR, worldOf, plain, source, ears } from '../mix/ways-kit';
import { gasMedium } from '../../../../../src/engine/sound/medium';
import { arcBetween, gradientAt } from '../../../../../src/engine/sound/room/gradient';
import { octavePower } from '../../../../../src/engine/sound/room/interference';
import { overGround } from '../../../../../src/engine/sound/room/surface';
import { traceBouncePaths } from '../../../../../src/engine/sound/room/paths/bounces';

it('keeps both signs of coherent pressure without a floor and resolves an octave over snow', () => {
  expect(octavePower(500, 1, 0, () => ({ re: 1, im: 0 }))).toBe(4);
  expect(octavePower(500, 1, 0, () => ({ re: -1, im: 0 }))).toBe(0);
  const medium = gasMedium(AIR)!;
  const snow = { densityKgM3: 240, soundMps: 450, reliefM: 0, hurst: 0.8, flowResistivityPaSM2: 8000 };
  for (const lag of [0, 0.0001, 0.003, 0.02]) {
    const reflected = (hz: number) => overGround(medium, snow, hz, 80, 0.03);
    expect(octavePower(500, 1, lag, reflected)).toBeCloseTo(octavePower(500, 1, lag, reflected, 8192), 3);
  }
});

it('follows a circle in either gradient and integrates reciprocal speed along it', () => {
  for (const gradient of [-0.8, 0.8]) {
    const medium = gasMedium({ ...AIR, shearPerS: [gradient, 0, 0] })!;
    const model = gradientAt(medium, [0, 0, 0], [300, 0, 0]);
    const arc = arcBetween([0, 0, 0], [300, 0, 0], model)!;
    const depthM = medium.soundMps / gradient, radiusM = Math.hypot(depthM, 150);
    for (const [x,, z] of arc.points(0.1)) expect(Math.hypot(x - 150, z + depthM)).toBeCloseTo(radiusM, 9);
    let delayS = 0;
    const half = Math.asin(150 / radiusM);
    for (let i = 0; i < 10000; i++) delayS += 2 * half / (10000 * Math.abs(gradient) * Math.cos(half * (2 * (i + 0.5) / 10000 - 1)));
    expect(arc.delayS).toBeCloseTo(delayS, 8);
    expect(arc.launchDir[2]).toBeCloseTo(-arc.arriveTravelDir[2], 10);
  }
});

it('moves the reflection point in shear instead of changing gain on the image path', () => {
  const bounce = (shear: number) => {
    const world = worldOf({ relief: plain('basalt') }, { air: { ...AIR, shearPerS: [shear, 0, 0] } });
    return traceBouncePaths(world, source(0, 0, 4), ears(100, 0, 10), [], { maxOrder: 1, probeRays: 0, includeRoughScatter: false }).bounced[0]!;
  };
  const flat = bounce(0), bent = bounce(0.5);
  expect(bent.points.length).toBeGreaterThan(3);
  const at = bent.points.reduce((a, p) => p[2] < a[2] ? p : a);
  expect(Math.abs(at[0] - flat.points[1]![0])).toBeGreaterThan(0.1);
  expect(bent.delay).toBeGreaterThan(flat.delay);
});
