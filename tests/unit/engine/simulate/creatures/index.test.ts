import { it, expect, describe } from 'vitest';
import { type WorldLimitsInput, type BodyKind, type Medium, bodyOf, REFERENCE_ADULT_INDIVIDUAL, MEDIA, getBaseBodyDesign } from '../../../../../src/makers/life/creatures';
import { childOf, draw } from '../../../../../src/core/random/chain';
import { compileBody } from '../../../../../src/makers/shared/motion/record';
import { SECOND } from '../../../../../src/universe/time/clock';
import { posed } from './walk';

describe('bodies: from a species to a body, grown not drawn', () => {
  it('grows 10,000 seeded bodies across diverse worlds and holds every physical law and motion compile invariant', () => {
    const worldPresets: readonly Partial<WorldLimitsInput>[] = [
      { gravityMS2: 9.81, airDensityKgM3: 1.225, pressurePa: 101325, oxygenShare: 0.21, starTempK: 5772, lightFluxWM2: 680, foodYieldKgKm2Yr: 450000 },
      { gravityMS2: 3.7, airDensityKgM3: 1.85, pressurePa: 145000, oxygenShare: 0.24, starTempK: 5100, lightFluxWM2: 410, foodYieldKgKm2Yr: 320000 },
      { gravityMS2: 19.6, airDensityKgM3: 2.9, pressurePa: 260000, oxygenShare: 0.19, starTempK: 5900, lightFluxWM2: 740, foodYieldKgKm2Yr: 520000 },
      { gravityMS2: 7.2, airDensityKgM3: 1.5, pressurePa: 115000, oxygenShare: 0.15, starTempK: 3200, lightFluxWM2: 42, foodYieldKgKm2Yr: 190000 },
      { gravityMS2: 9.81, airDensityKgM3: 1025, pressurePa: 1.8e6, oxygenShare: 0.18, starTempK: 5772, lightFluxWM2: 12, foodYieldKgKm2Yr: 280000, medium: 'water' },
      { gravityMS2: 8.5, airDensityKgM3: 1025, pressurePa: 9.5e6, oxygenShare: 0.12, starTempK: 4600, lightFluxWM2: 1e-11, foodYieldKgKm2Yr: 90000, medium: 'water' },
      { gravityMS2: 5.4, airDensityKgM3: 3.4, pressurePa: 310000, oxygenShare: 0.22, starTempK: 6400, lightFluxWM2: 910, foodYieldKgKm2Yr: 480000 },
      { gravityMS2: 12.2, airDensityKgM3: 0.95, pressurePa: 82000, oxygenShare: 0.18, starTempK: 4900, lightFluxWM2: 310, foodYieldKgKm2Yr: 260000 },
    ];

    let acceptedCount = 0;
    let walkedCount = 0;
    let swamCount = 0;
    let flewCount = 0;
    let plantCount = 0;

    for (let i = 1; i <= 10000; i++) {
      const spSeed = childOf(0x10000, 'species', i);
      const world = worldPresets[i % worldPresets.length]!;
      const isWater = world.medium === 'water';
      const uKind = draw(spSeed, 't.kind');
      const kind: BodyKind = !isWater && (world.lightFluxWM2 ?? 680) > 1 && uKind < 0.18 ? 'plant' : 'animal';
      const uWay = draw(spSeed, 't.way'), medium: Medium = isWater ? 'water' : uWay < 0.8 ? 'land' : 'air';
      const rawMassKg = kind === 'plant' ? 4 + 350 * draw(spSeed, 't.mass') : medium === 'air' ? 0.25 + 18 * draw(spSeed, 't.mass') : 0.5 + 420 * draw(spSeed, 't.mass');
      const rawHeightM = kind === 'plant'
        ? 0.8 + 14 * draw(spSeed, 't.height')
        : Math.max(0.15, 0.44 * Math.cbrt(rawMassKg));

      const res = bodyOf(
        {
          id: `sp-${i}`,
          seed: spSeed,
          kind,
          ...kind === 'animal' && { media: { [medium]: 1 } },
          trophic: kind === 'plant' ? 'autotroph' : draw(spSeed, 't.diet') < 0.65 ? 'herbivore' : 'carnivore',
          massKg: rawMassKg,
          heightM: rawHeightM,
          world,
        },
        REFERENCE_ADULT_INDIVIDUAL,
        0n,
      );

      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      const body = res.value;
      acceptedCount++;

      expect(body.totalMassKg).toBeGreaterThan(0);
      expect(Number.isFinite(body.totalMassKg)).toBe(true);
      expect(body.heightM).toBeGreaterThan(0);
      expect(body.bones.length).toBeGreaterThan(0);
      expect(body.flesh.length).toBeGreaterThan(0);

      const fleshSum = body.flesh.reduce((s, f) => s + f.massKg, 0);
      const jointSum = body.joints.reduce((s, j) => s + j.massKg, 0);
      expect(Math.abs(fleshSum - body.totalMassKg) / body.totalMassKg).toBeLessThan(1e-9);
      expect(Math.abs(jointSum - body.totalMassKg) / body.totalMassKg).toBeLessThan(1e-9);

      for (const b of body.bones) {
        expect(b.safetyFactor).toBeGreaterThanOrEqual(1.5);
        expect(b.lengthM).toBeGreaterThan(0);
      }

      for (const j of body.joints) {
        expect(j.strengthNm).toBeGreaterThan(0);
        expect(j.limitsRad.min[0]).toBeLessThanOrEqual(j.limitsRad.max[0]);
        expect(j.limitsRad.min[1]).toBeLessThanOrEqual(j.limitsRad.max[1]);
        expect(j.limitsRad.min[2]).toBeLessThanOrEqual(j.limitsRad.max[2]);
      }

      if ((world.lightFluxWM2 ?? 680) < 1e-9 && body.kind === 'animal') {
        expect(body.senses.some(s => s.kind === 'eye')).toBe(false);
        expect(body.senses.some(s => s.kind === 'lateral-line' || s.kind === 'feeler')).toBe(true);
      }

      const compiled = compileBody(body);
      expect(compiled.ok).toBe(true);
      if (!compiled.ok) continue;

      if (kind === 'plant') { plantCount++; continue; }
      expect(body.living.ways[medium].can, `${i} ${medium}`).toBe(true);
      expect(MEDIA.reduce((sum, m) => sum + body.living.ways[m].share, 0)).toBeCloseTo(1, 9);
      if (medium === 'land') walkedCount++; else if (medium === 'water') swamCount++; else flewCount++;
      if (i % 20 === 0) for (const at of [0n, SECOND * 2n]) expect(posed(compiled.value, at).engineJoints.every(Number.isFinite)).toBe(true);
    }

    expect(acceptedCount).toBe(10000);
    expect(walkedCount).toBeGreaterThan(50);
    expect(swamCount).toBeGreaterThan(50);
    expect(flewCount).toBeGreaterThan(20);
    expect(plantCount).toBeGreaterThan(20);
  });

  it('conserves species mass exactly across parts and joints for reference adults', () => {
    const cases = [
      { id: 'wolf', baseId: 'wolf', massKg: 42, heightM: 0.82 },
      { id: 'horse', baseId: 'horse', massKg: 460, heightM: 1.62 },
      { id: 'trout', baseId: 'trout', massKg: 1.6, heightM: 0.14, world: { medium: 'water' as const, airDensityKgM3: 1025 } },
      { id: 'quetzalcoatlus', baseId: 'quetzalcoatlus', massKg: 140, heightM: 1.8 },
      { id: 'oak', baseId: 'oak', kind: 'plant' as const, massKg: 4800, heightM: 21 },
      { id: 'reef-table', baseId: 'reef-table', kind: 'builder' as const, massKg: 85, heightM: 0.45, world: { medium: 'water' as const, airDensityKgM3: 1025 } },
    ];

    for (const c of cases) {
      const res = bodyOf(
        {
          id: c.id,
          seed: 7,
          baseId: c.baseId,
          ...(c.kind ? { kind: c.kind } : {}),
          massKg: c.massKg,
          heightM: c.heightM,
          ...(c.world ? { world: c.world } : {}),
        },
        REFERENCE_ADULT_INDIVIDUAL,
        0n,
      );
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      const b = res.value;
      expect(b.totalMassKg).toBeCloseTo(c.massKg, 8);
      const sumFlesh = b.flesh.reduce((s, f) => s + f.massKg, 0);
      const sumJoints = b.joints.reduce((s, j) => s + j.massKg, 0);
      expect(sumFlesh).toBeCloseTo(c.massKg, 8);
      expect(sumJoints).toBeCloseTo(c.massKg, 8);

      const compiled = compileBody(b);
      expect(compiled.ok).toBe(true);
      if (compiled.ok) {
        expect(compiled.value.totalMassKg).toBeCloseTo(c.massKg, 8);
      }
    }
  });

  it('refuses or mends bodies that break world laws and exercises every Result failure kind', () => {
    const parked = bodyOf({ id: 'red-deer', seed: 1, massKg: 95, heightM: 1.1 });
    expect(parked.ok).toBe(false);
    if (!parked.ok) expect(parked.error.kind).toBe('parked-design');

    const parkedBird = getBaseBodyDesign('pigeon');
    expect(parkedBird.ok).toBe(false);
    if (!parkedBird.ok) expect(parkedBird.error.kind).toBe('parked-design');

    const unknownBase = getBaseBodyDesign('nonexistent-phantom-base');
    expect(unknownBase.ok).toBe(false);
    if (!unknownBase.ok) expect(unknownBase.error.kind).toBe('unknown-base');

    const badMass = bodyOf({ id: 'zero', seed: 1, massKg: -5, heightM: 1 });
    expect(badMass.ok).toBe(false);
    if (!badMass.ok) expect(badMass.error.kind).toBe('invalid-species');

    const noAirFlier = bodyOf({
      id: 'vacuum-flier',
      seed: 2,
      media: { air: 1 },
      massKg: 12,
      heightM: 0.7,
      world: { airDensityKgM3: 0.02, pressurePa: 6000, oxygenShare: 0.5 },
    });
    expect(noAirFlier.ok).toBe(false);
    if (!noAirFlier.ok) expect(noAirFlier.error.kind).toBe('air-too-thin-to-fly');

    const thinFloat = bodyOf({
      id: 'thin-floater',
      seed: 3,
      baseId: 'aloft-hollowhill',
      massKg: 400,
      heightM: 18,
      world: { airDensityKgM3: 0.0002, pressurePa: 20, oxygenShare: 0 },
    });
    expect(thinFloat.ok).toBe(false);
    if (!thinFloat.ok) expect(thinFloat.error.kind).toBe('float-cannot-lift');

    const anoxicAnimal = bodyOf({
      id: 'anoxic-beast',
      seed: 4,
      massKg: 30,
      heightM: 0.8,
      world: { oxygenShare: 0.001, pressurePa: 50000 },
    });
    expect(anoxicAnimal.ok).toBe(false);
    if (!anoxicAnimal.ok) expect(anoxicAnimal.error.kind).toBe('oxygen-too-low');

    const barrenFood = bodyOf({
      id: 'starved-giant',
      seed: 5,
      massKg: 5000,
      heightM: 4,
      world: { foodYieldKgKm2Yr: 0 },
    });
    expect(barrenFood.ok).toBe(false);
    if (!barrenFood.ok) expect(barrenFood.error.kind).toBe('food-too-scarce');

    const darkPlant = bodyOf({
      id: 'pitch-black-tree',
      seed: 6,
      kind: 'plant',
      trophic: 'autotroph',
      massKg: 300,
      heightM: 8,
      world: { lightFluxWM2: 0.001 },
    });
    expect(darkPlant.ok).toBe(false);
    if (!darkPlant.ok) expect(darkPlant.error.kind).toBe('starlight-absent-for-plant');

    const crushedBone = bodyOf({
      id: 'hyper-gravity-titan',
      seed: 7,
      massKg: 25000,
      heightM: 3.5,
      strictLimits: true,
      world: { gravityMS2: 95, foodYieldKgKm2Yr: 1e9 },
    });
    expect(crushedBone.ok).toBe(false);
    if (!crushedBone.ok) expect(crushedBone.error.kind).toBe('bone-crushed');

    const burnedLith = bodyOf({
      id: 'oxidized-lith',
      seed: 8,
      kind: 'lith',
      trophic: 'chemotroph',
      massKg: 400,
      heightM: 0.5,
      world: { temperatureK: 480, pressurePa: 1e7, oxygenShare: 0.05 },
    });
    expect(burnedLith.ok).toBe(false);
    if (!burnedLith.ok) expect(burnedLith.error.kind).toBe('chemistry-unfit');

    const disabledImagined = bodyOf({
      id: 'cloud-disabled',
      seed: 9,
      baseId: 'aloft-stayer',
      homeKind: 'giants-air',
      massKg: 12,
      heightM: 1.2,
      world: { imaginedLife: false },
    });
    expect(disabledImagined.ok).toBe(false);
    if (!disabledImagined.ok) expect(disabledImagined.error.kind).toBe('imagined-life-disabled');

    const mendedHeavy = bodyOf({
      id: 'mended-heavy-walker',
      seed: 10,
      massKg: 600,
      heightM: 1.5,
      world: { gravityMS2: 24, oxygenShare: 0.05, pressurePa: 101325, lightFluxWM2: 2.5, starTempK: 3400 },
    });
    expect(mendedHeavy.ok).toBe(true);
    if (mendedHeavy.ok) {
      expect(mendedHeavy.value.lawNotes.some(n => n.action === 'mended')).toBe(true);
    }

    const badCompileNoRoot = compileBody({
      id: 'planted-fault',
      material: { substance: 'bone', densityKgM3: 1000, modulusPa: 1e9, dampingRatio: 0.2 },
      trunkHalfLengthM: 0.5,
      trunkHalfWidthM: 0.2,
      bellyClearanceM: 0.4,
      joints: [
        { id: 'a', parent: 'b', restOffsetM: [0, 0, 0], lengthM: 0.2, radiusM: 0.05, limitsRad: { min: [-1, -1, -1], max: [1, 1, 1] } },
        { id: 'b', parent: 'a', restOffsetM: [0, 0, 0], lengthM: 0.2, radiusM: 0.05, limitsRad: { min: [-1, -1, -1], max: [1, 1, 1] } },
      ],
      chains: [],
    });
    expect(badCompileNoRoot.ok).toBe(false);
    if (!badCompileNoRoot.ok) expect(badCompileNoRoot.error.kind).toBe('ring-of-joints');
  });
});
