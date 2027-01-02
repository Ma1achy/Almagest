import { NearField } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/near/starfield';
import { fieldInput } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/near/population';
import { componentSamples } from '../../scene/stellar/samples';
import { MEASURED as PRESETS } from '../../../../../helpers/presets';
import { BAR_Q, barShape } from '../../../../../../../src/makers/cosmos/galaxy/physics/stellar/bar.twin';
import { points } from '../../../../../../../src/engine/render/drawn/placement/anchors';
import { SCENE_RD } from '../../../../../../../src/core/physics/dynamics/units';
import { galaxyLight } from '../../scene/light';
import { fieldDifference, liveField, outerFirstHarmonic } from './field-witness';
import { lightByAge, AGE_ROW_STEP } from '../../../../../../../src/makers/cosmos/galaxy/physics/stellar/ages';
import { spiralArmAngleAtR } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { expect, it } from 'vitest';
import { makeGalaxyPopulation } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { galaxyLightPlan, galaxyPlaceSource, stellarComponentModel } from '../../../../../../../src/makers/cosmos/galaxy/scene/stellar/places';
import { GalaxyPotential } from '../../../../../../../src/makers/cosmos/galaxy/physics/potential';
import { findScenario as accepted, withGenerator } from '../../../../../../../src/makers/cosmos/galaxy/presets/index';
import { stellarLight } from '../../../../../../../src/makers/cosmos/galaxy/scene/stellar/populations';
import { buildGalaxyStructureContext } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { galaxyInput, lightOfMass, stellarBudget, stellarML, thickMetals } from '../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { kingTable } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/cluster-king';
import { C_GLOBULAR } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/cluster-budgets';
import { PC_PER_KPC } from '../../../../../../../src/core/physics/frames/coordinates';
import { associationClock } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/associations';
import { type ProceduralGalaxyParams } from '../../../../../../../src/makers/cosmos/galaxy/types';

const controls = {
  pitchDeg: 1, intrinsicLum1e6LsunR: 2928, gasFraction: .02, knots: .025, bar: .03,
  barWidth: .03, kpcPerUnit: .02, barLen: .02, barAngleDeg: 1, arms: .05, armWidth: .02, armStrength: .02, flocc: .02,
  vary: .02, bulge: .01, bulgeSize: .01, bulgeFlat: .01, sersicN: .05, halo: .01,
  ring: .02, outerRing: .02, ringR: .02, nuclearRing: .02,
  bpPseudobulge: .02, thick: .005, stellarMixing: .02, discBreakRadius: .04, discBreak: .05, stellarTimeMyr: .25,
  warpStrength: .02, warpAngleDeg: 1, lopsidedM1: .01, isophoteTwistDeg: 1,
  coreBreak: .01, quenchRadius: .02, clumpVdi: .02,
  polarTiltDeg: 1, ramAngleDeg: 1, companions: .02,
} satisfies Partial<Record<keyof ProceduralGalaxyParams, number>>;
const findScenario = (id: string) => ({ params: withGenerator(accepted(id)!.params, 'measured') });
const host = { ...PRESETS.spiral, bar: .58, barWidth: .34, armWidth: .14, kpcPerUnit: 6, ring: .41, outerRing: .27, nuclearRing: .4,
  warpStrength: .32, gasFraction: .23, vary: .63, polarRing: .13,
  stellarMixing: .82, discBreakRadius: 2.45, discBreak: .2, warpAngleDeg: 25, ramAngleDeg: 135, polarTiltDeg: 84, ramPressure: .12, companions: .3, enableFractalDust: false, enableHiiNebulae: false };

function catalogue(p: ProceduralGalaxyParams) {
  const model = stellarComponentModel(buildGalaxyStructureContext(p));
  return model.weights
    .filter(({ kind }) => kind !== 'clusters' && kind !== 'hii')
    .map(({ kind, weight }) => ({ kind, weight, points: componentSamples(model, kind, 256) }));
}

function catalogueChange(reference: ReturnType<typeof catalogue>, changed: ReturnType<typeof catalogue>) {
  let shift = 0;
  for (const { kind, weight, points: before } of reference) {
    const after = changed.find(entry => entry.kind === kind);
    expect(after?.points).toHaveLength(before.length);
    shift += Math.abs(weight - after!.weight);
    for (const [i, point] of before.entries()) {
      const next = after!.points[i]!;
      shift += weight * Math.hypot(point.x - next.x, point.y - next.y, point.z - next.z) / before.length;
    }
  }
  return shift;
}

it('keeps stellar addresses stable and converges under step subdivision', () => {
  const params = { ...host, gasFraction: 0 };
  const drawn = points(params, params, 4096, params.seed);
  expect(drawn.n).toBeGreaterThan(0);
  expect(new Set(drawn.id).size).toBe(drawn.n);
  expect(points(params, params, 4096, params.seed)).toEqual(drawn);

  const reference = catalogue(host);
  for (const [key, step] of Object.entries({ ...controls, boxyA4: .002 })) {
    const value = (host as ProceduralGalaxyParams)[key as keyof ProceduralGalaxyParams] as number ?? 0;
    const sweep = [1, .5, .25, .125].map(h =>
      catalogueChange(reference, catalogue({ ...host, [key]: value + step * h })));
    for (let j = 1; j < sweep.length; ++j) {
      expect(sweep[j]!, key).toBeLessThan(.78 * sweep[j-1]! + .00002);
    }
  }
});

it('advances an association in Myr and extinguishes it before slot reuse', () => {
  const start = associationClock(328, 13, 0);
  const birth = 72 - start.ageMyr;
  expect(associationClock(328, 13, birth - 1).ageMyr).toBeCloseTo(71);
  expect(associationClock(328, 13, birth).weight).toBeCloseTo(0);
  expect(associationClock(328, 13, birth + 1).generation).toBe(start.generation + 1);
});

it('recovers the assigned spheroid mass regardless of the other light pools', () => {
  for (const enableCameraStars of [false, true]) for (const bulge of [.04, .2, .63, .86]) {
    const p = {...host, polarRing: 0, bulge, enableCameraStars};
    const plan = galaxyLightPlan(buildGalaxyStructureContext(p));
    const luminosity = plan.wBulge * plan.totalStellarLum1e6LsunR;
    expect(luminosity * 1e6 * stellarML(10, 0) / stellarBudget(p).stellarMass).toBeCloseTo(bulge, 5);
  }
});

it('gives a host with a polar ring the spheroid of its own mass, not of the ring\'s too', () => {
  const { parts } = galaxyPlaceSource({ ...host, bulge: .04, enableCameraStars: false });
  expect(parts).toHaveLength(2);
  const own = parts[0]!.ctx, plan = galaxyLightPlan(own);
  const luminosity = plan.wBulge * plan.totalStellarLum1e6LsunR;
  expect(luminosity * 1e6 * stellarML(10, 0) / stellarBudget(own.params).stellarMass).toBeCloseTo(.04, 5);
});

it('crossfades adjacent periodic forces at half an arm', () => {
  const force = (arms: number, phi = .57) => {
    const potential = new GalaxyPotential(galaxyInput({...host, arms}));
    return potential.perturbation(2 * potential.rd, phi, 12);
  };
  expect(force(2.5)).toBeCloseTo((force(2) + force(3)) / 2, 8);
  expect(force(2.5, .57 + Math.PI * 2)).toBeCloseTo(force(2.5), 8);
});

it('keeps the bar visible and the diffuse disc dominant in intrinsic r light', () => {
  for (const bar of [.6, .92]) {
    const p = { ...PRESETS.barred, bar, enableFractalDust: false };
    const { weights } = stellarComponentModel(buildGalaxyStructureContext(p));
    const barShare = weights.find(component => component.kind === 'bar')!.weight;
    const discShare = weights.find(component => component.kind === 'disc')!.weight;
    expect(barShare).toBeGreaterThan(.1);
    expect(barShare).toBeLessThan(.3);
    expect(discShare).toBeGreaterThan(.5);
  }
});

it('preserves spiral dust heating when the camera resolves the bright tail', () => {
  const diffuse = makeGalaxyPopulation({ ...PRESETS.spiral, enableCameraStars: false });
  const resolved = makeGalaxyPopulation({ ...PRESETS.spiral, enableCameraStars: true });
  expect(diffuse.resolvedStarLum1e6LsunR).toBe(0);
  expect(resolved.resolvedStarLum1e6LsunR).toBeGreaterThan(0);
  // source: Measured effective log age difference 5.1e-5 in half precision on 24 December 2026.
  expect(Math.abs(resolved.absorbedBol1e6Lsun / diffuse.absorbedBol1e6Lsun - 1)).toBeLessThan(1e-4);
});

it('keeps compact clusters and expanding associations at physical sizes', () => {
  function radii(kpcPerUnit: number) {
    const { structureCtx } = makeGalaxyPopulation({
      ...PRESETS.spiral, kpcPerUnit, enableFractalDust: false,
    });
    return (structureCtx.clusters ?? [])
      .filter(c => c.concentration !== C_GLOBULAR)
      .map(c => PC_PER_KPC * kpcPerUnit * c.tidal[1] * kingTable(c.concentration).halfLight)
      .sort((a, b) => a - b);
  }
  const small = radii(4), large = radii(12);
  expect(small.length).toBeGreaterThan(500);
  expect(large).toHaveLength(small.length);
  for (const [q, lo, hi] of [[.1, 2, 5], [.5, 25, 95], [.9, 90, 160]] as const) {
    const i = Math.floor(q * small.length);
    expect(small[i]).toBeGreaterThan(lo);
    expect(small[i]).toBeLessThan(hi);
    expect(large[i]).toBeCloseTo(small[i]!, 4);
  }
});

it('retains a faint extended disc beyond a thin-disc truncation', () => {
  function outer(discBreak: number) {
    const p = { ...PRESETS.spiral, discBreak, enableFractalDust: false };
    const model = stellarComponentModel(buildGalaxyStructureContext(p));
    const count = (thickLight: number) => componentSamples({ ...model, thickLight }, 'disc', 16384, true)
      .filter(point => Math.hypot(point.x, point.y) > 4 * SCENE_RD).length;
    return { thin: count(0), thick: count(1) };
  }
  const cut = outer(.85), extended = outer(-.35);
  expect(cut.thin).toBeLessThan(extended.thin / 2);
  expect(cut.thick).toBeGreaterThan(0);
  expect(cut.thick).toBe(extended.thick);
});

it('does not create a third harmonic in an axisymmetric field population', () => {
  const ctx = buildGalaxyStructureContext({ ...PRESETS.spiral, bar: 0, arms: 0, armStrength: 0, enableFractalDust: false });
  const disc = new NearField(fieldInput(ctx), () => 1);
  const amplitude = Array.from({ length: 8 }, (_, i) => {
    const radius = .4 + (i + .5) * .12;
    let real = 0, imaginary = 0, light = 0;
    for (let azimuth = 0; azimuth < 64; azimuth++) {
      const phi = 2 * Math.PI * (azimuth + .5) / 64;
      const density = disc.density(radius * Math.cos(phi), radius * Math.sin(phi), 0)[1];
      real += density * Math.cos(3 * phi);
      imaginary += density * Math.sin(3 * phi);
      light += density;
    }
    expect(light).toBeGreaterThan(0);
    return Math.hypot(real, imaginary) / light;
  });
  expect(amplitude.reduce((sum, a) => sum + a, 0) / amplitude.length).toBeLessThan(.2);
});

function barPast(from: number): number {
  let past = 0;
  for (let i = 0; i < 80; i++) for (let j = 0; j < 100; j++) past += 2 * (1 - from) * barShape(from + (1 - from) * (i + .5) / 80, (j + .5) / 250, BAR_Q) / 80 / 250;
  return past;
}

it('gives the bar its measured width, and light at both orbital turning points', () => {
  const p = { ...PRESETS.barred, seed: 1269899, barAngleDeg: 0, enableFractalDust: false };
  const bar = componentSamples(stellarComponentModel(buildGalaxyStructureContext(p)), 'bar', p.nStellar);
  let total = 0, inner = 0, second = 0, left = 0, right = 0;
  for (const point of bar) {
    const x = point.x / p.barLen, y = point.y / p.barLen;
    total++;
    if (Math.abs(x) < .4) {
      inner++;
      second += y * y;
    }
    if (x < -.6) left++;
    if (x > .6) right++;
  }
  // source: Profile in makers/cosmos/galaxy/physics/stellar/bar.ts.
  let s0 = 0, s2 = 0;
  for (let i = 0; i < 40; i++) for (let j = 0; j < 100; j++) {
    const v = (j + .5) / 250, s = barShape((i + .5) / 100, v, BAR_Q);
    s0 += s; s2 += s * v * v;
  }
  expect(Math.sqrt(second / inner) / Math.sqrt(s2 / s0)).toBeGreaterThan(.9);
  expect(Math.sqrt(second / inner) / Math.sqrt(s2 / s0)).toBeLessThan(1.1);
  expect(Math.min(left, right) / total).toBeGreaterThan(.75 * barPast(.6));
});

it('preserves the recent light odds of a disc without a gas model when ageing the underlying disc', () => {
  const p = { ...PRESETS.spiral, bulge: 0, gasFraction: 0 };
  const { activity, recentLight, discML } = stellarBudget(p);
  const fraction = .025 * activity;
  const odds = fraction * stellarML(9.5, 0) / ((1 - fraction) * stellarML(8.1, 0));
  expect(recentLight / (1 - recentLight)).toBeCloseTo(odds, 10);
  expect(discML).toBeCloseTo(recentLight * stellarML(8.1, 0) + (1 - recentLight) * stellarML(9.76, 0), 10);
});

it('lights a scene of a given mass by the stars it forms, and finds that mass again', () => {
  for (const p of [PRESETS.spiral, PRESETS.barred, PRESETS.elliptical, findScenario('milky_way')!.params, findScenario('real_m33')!.params]) {
    const { stellarMass, recentLight } = stellarBudget(p), ctx = buildGalaxyStructureContext(p), light = stellarLight(p, ctx);
    expect(lightOfMass(p, stellarMass).light / (p.intrinsicLum1e6LsunR * 1e6)).toBeCloseTo(1, 9);
    if (p !== PRESETS.elliptical) expect((light.ob + light.hii + light.dispersed + light.field + light.resolved) / recentLight).toBeCloseTo(1, 1);
  }
});

it('recovers the disc mass from the live SSP quantiles and the thick disc', () => {
  for (const preset of [PRESETS.spiral, PRESETS.barred]) {
    const p = { ...preset, enableCameraStars: false, enableStarClusters: false, enableHiiNebulae: false };
    const made = makeGalaxyPopulation(p);
    const ctx = made.structureCtx, plan = galaxyLightPlan(ctx);
    const { light, kinds } = fieldInput(ctx);
    let fieldMass = 0;
    for (const [population, rows] of kinds.entries()) {
      let ml = 0;
      for (let i = 0; i < rows.length; i += 2) ml += stellarML(rows[i]!, rows[i + 1]!);
      fieldMass += light[population]! * ml / (rows.length / 2);
    }
    const budget = plan.totalStellarLum1e6LsunR;
    const thickLight = (plan.wDisc + plan.field) * budget - light[0] - light[1];
    expect(thickLight).toBeGreaterThan(0);
    // source: subsystems/near/starfield.ts, thick-disc and dispersed-population ages.
    const thickMass = thickLight * stellarML(9.88, thickMetals(plan.light.stellarMass));
    const assigned = budget * (plan.discMass + plan.tracerML * plan.field - plan.dispersed * stellarML(7.4, 0));
    expect((fieldMass + thickMass) / assigned).toBeCloseTo(1, 2);
    const total = galaxyLight(made);
    expect((total.all - total.lines) / p.intrinsicLum1e6LsunR).toBeCloseTo(1, 5);
  }
});

it('keeps the spiral near the Bell et al. relation, on the Kroupa scale, at g-r = 0.6', () => {
  const p = PRESETS.spiral;
  const ml = stellarBudget(p).stellarMass / (p.intrinsicLum1e6LsunR * 1e6);
  expect(Math.abs(Math.log10(ml) - (-.306 + 1.097 * .6 + Math.log10(.61 / .7)))).toBeLessThan(.05);
});

it('builds a coherent outer first harmonic in the live disc', () => {
  const p = { ...PRESETS.barred, enableFractalDust: false, lopsidedM1: 0 };
  const symmetric = outerFirstHarmonic(liveField({ ...p, vary: 0 }));
  const perturbed = outerFirstHarmonic(liveField({ ...p, vary: .55 }));
  expect(perturbed).toBeGreaterThan(2 * symmetric);
});

it('depletes young light inside a strong bar and bends both ends into the arms', () => {
  function centreShare(p: ProceduralGalaxyParams, radius: number) {
    const ages = lightByAge(buildGalaxyStructureContext(p));
    let inner = 0, whole = 0;
    for (let i = 0; i < ages.length / 4; i++) {
      const r = (i + .5) * AGE_ROW_STEP, light = r * ages[4 * i]!;
      if (r < radius) inner += light;
      whole += light;
    }
    return inner / whole;
  }
  const p = { ...PRESETS.barred, barAngleDeg: 0, enableFractalDust: false };
  expect(centreShare(p, .6 * p.barLen)).toBeLessThan(centreShare({ ...p, bar: 0 }, .6 * p.barLen));
  const [leftHanded, rightHanded] = ([-1, 1] as const).map(winding => {
    const model = stellarComponentModel(buildGalaxyStructureContext({ ...p, winding }));
    return componentSamples(model, 'bar', p.nStellar);
  });
  const ends = [0, 0], lean = [0, 0];
  for (const [i, before] of leftHanded!.entries()) {
    if (Math.abs(before.x) > .75 * p.barLen) {
      const k = before.x > 0 ? 0 : 1;
      ends[k]!++;
      lean[k]! += Math.sign(before.x) * (rightHanded![i]!.y - before.y) / (2 * p.barLen);
    }
  }
  expect(Math.min(...ends) / leftHanded!.length).toBeGreaterThan(.75 * barPast(.75));
  for (const k of [0, 1]) expect(lean[k]! / ends[k]!).toBeGreaterThan(.01);
});

it('keeps young clusters and a broad underlying field just beyond each bar end', () => {
  const p = { ...PRESETS.barred, seed: 1269899, barAngleDeg: 0 };
  const { structureCtx: ctx } = makeGalaxyPopulation(p);
  const young = [0, 0];
  for (const { center: [x, y], concentration, lum1e6LsunR } of ctx.clusters ?? []) {
    const radius = Math.hypot(x, y);
    if (radius >= p.barLen && radius <= 1.35 * p.barLen && concentration !== C_GLOBULAR && lum1e6LsunR > 0) {
      young[x > 0 ? 1 : 0]!++;
    }
  }
  expect(Math.min(...young)).toBeGreaterThan(1);
  const field = new NearField(fieldInput(ctx), () => 1);
  const radius = 1.175 * p.barLen;
  for (const arm of [0, 1]) {
    const phi = spiralArmAngleAtR(ctx, arm, radius);
    const density = (offset: number, z: number) => field.density(radius * Math.cos(phi + offset), radius * Math.sin(phi + offset), z)[0];
    const crest = density(0, 0);
    expect(crest).toBeGreaterThan(0);
    for (const edge of [-.10 / radius, .10 / radius]) {
      expect(density(edge, .04)).toBeGreaterThan(.1 * crest);
    }
  }
});

it('keeps outer and narrow-arm field light continuous across small edits', () => {
  const base = { ...host, bar: .83, armWidth: .11, lopsidedM1: .56, discBreak: -.25,
    discBreakRadius: 2.32, mergerSep: 1.1, mergerAngleDeg: 38, mergerMassRatio: .7 };
  const reference = liveField(base);
  for (const [key, step] of Object.entries({
    pitchDeg: 1, bar: .01, barLen: .01, barWidth: .005, discBreak: .05,
    discBreakRadius: .03, mergerSep: .01, mergerAngleDeg: 1, mergerMassRatio: .01,
    vary: .01, thick: .002, warpStrength: .01, warpAngleDeg: 1, stellarTimeMyr: .1,
    armWidth: .01, lopsidedM1: .02, kpcPerUnit: .02,
  })) {
    const value = (base as ProceduralGalaxyParams)[key as keyof ProceduralGalaxyParams] as number ?? 0;
    const delta = (h: number) => fieldDifference(reference, liveField({ ...base, [key]: value + h }));
    expect(delta(step / 4), key).toBeLessThan(.45 * delta(step) + .00002);
  }
  expect(fieldDifference(reference, liveField({ ...base, pitchDeg: base.pitchDeg + 1 }))).toBeGreaterThan(0);
  expect(fieldDifference(reference, liveField({ ...base, lopsidedM1: 0 }))).toBeGreaterThan(0);
});
