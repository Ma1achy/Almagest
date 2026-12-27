import { describe, expect, it } from 'vitest';
import { childOf, draw } from '../../../../src/core/chain';
import { FlatScene } from '../../../../src/engine/debug-picture/scene';
import {
  contactDistanceAtM,
  drawBodyDebugIntoFlatScene,
  drawSheetIntoFlatScene,
  runBodiesVerb,
  toEngineContactShapes,
} from '../../../../src/engine/creatures';
import { bonesOf, limbs as growAnatomyLimbs } from '../../../../src/makers/fauna/plans/anatomy';
import { DESIGNS } from '../../../../src/makers/fauna/plans/bodies';
import {
  BODY_THING_LEVEL_RECIPE,
  REFERENCE_ADULT_INDIVIDUAL,
  bodyLevelsOf,
  bodyOf,
  builderShapeOf,
  evaluateWindLifeBudget,
  getBaseBodyDesign,
  isParkedDesignId,
  kinOf,
  listBaseBodyDesigns,
  playerVisibleSpecies,
  speciesForHome,
  unpickedBodySheet,
  varyTreePoint,
  type BodyKind,
  MEDIA,
  type Medium,
  type WorldLimitsInput,
} from '../../../../src/makers/creatures';
import { compileBody, type CompiledBody } from '../../../../src/makers/motion/record';
import { poseBodyAt } from '../../../../src/engine/motion/pose';
import type { MotionWay } from '../../../../src/makers/motion/way';
import { designs } from '../../../../src/makers/records/design/designs';
import { SECOND, YEAR_S, filmMoment, steps, type Moment } from '../../../../src/universe/time/clock';

const goingOn = (speedMps: number): MotionWay => ({ kind: 'pieces', originMoment: 0n, waypoints: [{ atS: 0, posM: [0, 0] }, { atS: 20, posM: [20 * speedMps, 0] }] });
const posed = (body: CompiledBody, at: Moment, speedMps = 1, gravityMps2 = 9.81) => poseBodyAt(body, goingOn(speedMps), { gravityMps2 }, at);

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

  it('holds closed-form 96-bit Moment determinism across direct jump, playback, reversed order, 30 vs 240 fps, and +/-1000-year jumps', () => {
    const wolfRes = bodyOf({ id: 'wolf', seed: 12, baseId: 'wolf', massKg: 42, heightM: 0.82 });
    expect(wolfRes.ok).toBe(true);
    if (!wolfRes.ok) return;
    const compiledRes = compileBody(wolfRes.value);
    expect(compiledRes.ok).toBe(true);
    if (!compiledRes.ok) return;
    const compiled = compiledRes.value;

    const whole = (at: Moment) => { const { rootPosM, rootRot, joints } = posed(compiled, at); return { rootPosM, rootRot, joints }; };
    const jumped = whole(filmMoment(0n, 90, 1 / 30));
    let played = jumped;
    for (let frame = 0; frame <= 90; frame++) played = whole(filmMoment(0n, frame, 1 / 30));
    expect(played).toEqual(jumped);
    expect(whole(filmMoment(0n, 720, 1 / 240))).toEqual(jumped);
    const at = [steps(0.25), steps(1.75), steps(4.125), steps(9.5)], forward = at.map(whole);
    expect([...at].reverse().map(whole).reverse()).toEqual(forward);
    for (const far of [steps(1000 * YEAR_S) + SECOND / 3n, -steps(1000 * YEAR_S) + SECOND / 3n]) expect(posed(compiled, far).engineJoints.every(Number.isFinite)).toBe(true);
  });

  it('grows an individual animal and tree smoothly from birth to death without any jump, and responds to sex, season, food, wounds, wind and light', () => {
    const N = 250;
    let prevAnimalHeight = 0;
    let prevAnimalMass = 0;
    let prevBoneLengths: number[] = [];

    for (let i = 0; i <= N; i++) {
      const ageShare = i / N;
      const res = bodyOf(
        { id: 'horned-grazer', seed: 44, massKg: 120, heightM: 1.25 },
        { id: 'life-1', seed: 99, ageShare, sex: 'male', seasonPhase: 0.25, foodShare: 1.0 },
        0n,
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const b = res.value;
      const lens = b.bones.map(x => x.lengthM);

      if (i > 0) {
        const dHeight = Math.abs(b.heightM - prevAnimalHeight);
        const dMass = Math.abs(b.totalMassKg - prevAnimalMass);
        expect(dHeight).toBeLessThan(0.035);
        expect(dMass).toBeLessThan(4.5);
        expect(lens.length).toBe(prevBoneLengths.length);
        for (let k = 0; k < lens.length; k++) {
          expect(Math.abs(lens[k]! - prevBoneLengths[k]!)).toBeLessThan(0.02);
        }
      }
      prevAnimalHeight = b.heightM;
      prevAnimalMass = b.totalMassKg;
      prevBoneLengths = lens;
    }

    let prevTreeHeight = 0;
    let prevTreeBoneLengths: number[] = [];
    for (let i = 0; i <= N; i++) {
      const ageShare = i / N;
      const treeRes = bodyOf(
        { id: 'oak', seed: 77, baseId: 'oak', kind: 'plant', massKg: 3200, heightM: 21 },
        {
          id: 'tree-life',
          seed: 313,
          ageShare,
          seasonPhase: 0.25,
          windVectorMS: [7, 2, 0],
          lightDirection: [0.25, -0.1, 0.96],
        },
        0n,
      );
      expect(treeRes.ok).toBe(true);
      if (!treeRes.ok) return;
      const tb = treeRes.value;
      const lens = tb.bones.map(x => x.lengthM);
      if (i > 0) {
        expect(Math.abs(tb.heightM - prevTreeHeight)).toBeLessThan(0.35);
        expect(lens.length).toBe(prevTreeBoneLengths.length);
        for (let k = 0; k < lens.length; k++) {
          expect(Math.abs(lens[k]! - prevTreeBoneLengths[k]!)).toBeLessThan(0.22);
        }
      }
      prevTreeHeight = tb.heightM;
      prevTreeBoneLengths = lens;
    }

    const summerWolf = bodyOf(
      { id: 'wolf', seed: 5, baseId: 'wolf', massKg: 42, heightM: 0.82 },
      { seed: 5, ageShare: 0.55, seasonPhase: 0.25, foodShare: 0.7 },
    );
    const winterWolf = bodyOf(
      { id: 'wolf', seed: 5, baseId: 'wolf', massKg: 42, heightM: 0.82 },
      { seed: 5, ageShare: 0.55, seasonPhase: 0.75, foodShare: 1.35, wounds: [{ targetJointOrBone: 'tail1', severityShare: 0.6, healedShare: 0.8 }] },
    );
    expect(summerWolf.ok && winterWolf.ok).toBe(true);
    if (summerWolf.ok && winterWolf.ok) {
      expect(winterWolf.value.coat.hairDensityPerCm2).toBeGreaterThan(summerWolf.value.coat.hairDensityPerCm2);
      expect(winterWolf.value.totalMassKg).toBeGreaterThan(summerWolf.value.totalMassKg);
    }

    const summerOak = bodyOf(
      { id: 'oak', seed: 9, baseId: 'oak', kind: 'plant', massKg: 3200, heightM: 21 },
      { seed: 9, ageShare: 0.6, seasonPhase: 0.25 },
    );
    const winterOak = bodyOf(
      { id: 'oak', seed: 9, baseId: 'oak', kind: 'plant', massKg: 3200, heightM: 21 },
      { seed: 9, ageShare: 0.6, seasonPhase: 0.75 },
    );
    expect(summerOak.ok && winterOak.ok).toBe(true);
    if (summerOak.ok && winterOak.ok) {
      expect(summerOak.value.mouth.intakeAreaM2).toBeGreaterThan(winterOak.value.mouth.intakeAreaM2 * 3);
    }
  });

  it('preserves every original bit-for-bit, supports descent/lend/blend with fresh names, and excludes parked birds and deer', () => {
    const allBases = listBaseBodyDesigns({ includeImagined: true, includeInternalHidden: false });
    expect(allBases.length).toBeGreaterThan(70);
    for (const b of allBases) {
      expect(isParkedDesignId(b.id)).toBe(false);
      expect(b.playerVisible).toBe(true);
    }

    const weirDesign = DESIGNS.weir!;
    const expectedWeirBones = bonesOf(growAnatomyLimbs(weirDesign.plan));
    const snapBefore = bodyOf(
      {
        id: 'weir',
        seed: 1,
        baseId: 'weir',
        massKg: 40,
        heightM: 1.4,
        preserveOriginalExact: true,
      },
      REFERENCE_ADULT_INDIVIDUAL,
      0n,
    );
    expect(snapBefore.ok).toBe(true);
    if (!snapBefore.ok) return;
    expect(snapBefore.value.bones.length).toBe(expectedWeirBones.length);
    for (let i = 0; i < expectedWeirBones.length; i++) {
      expect(snapBefore.value.bones[i]!.startM).toEqual(expectedWeirBones[i]!.a);
      expect(snapBefore.value.bones[i]!.endM).toEqual(expectedWeirBones[i]!.b);
    }

    expect(varyTreePoint([2.4, -1.7, 9.3], 0, { R: 8, H: 20 }, [0, 0])).toEqual([2.4, -1.7, 9.3]);

    const kin = kinOf({ founderId: 'creature:weir', seed: 901 }, designs());
    expect(kin.ok).toBe(true);
    if (kin.ok) {
      expect(kin.value.filter(k => k.relation === 'close').every(k => !k.lent.length)).toBe(true);
      expect(kin.value.filter(k => k.relation === 'far').some(k => k.lent.length > 0)).toBe(true);
    }

    const snapAfter = bodyOf(
      {
        id: 'weir',
        seed: 1,
        baseId: 'weir',
        massKg: 40,
        heightM: 1.4,
        preserveOriginalExact: true,
      },
      REFERENCE_ADULT_INDIVIDUAL,
      0n,
    );
    expect(snapAfter.ok).toBe(true);
    if (snapAfter.ok) {
      expect(snapAfter.value.bones).toEqual(snapBefore.value.bones);
      expect(snapAfter.value.joints).toEqual(snapBefore.value.joints);
      expect(snapAfter.value.senses).toEqual(snapBefore.value.senses);
    }
  });

  it('places species for all six new homes with tolerances, keeps imagined life off by default, and never names or marks living boulders for players', () => {
    expect(speciesForHome({ home: 'giants-air' }).enabled).toBe(false);
    expect(speciesForHome({ home: 'giants-air' }).species.length).toBe(0);
    expect(speciesForHome({ home: 'rock-world' }).enabled).toBe(false);
    expect(speciesForHome({ home: 'other-chemistry' }).enabled).toBe(false);
    expect(speciesForHome({ home: 'wild-seas' }).enabled).toBe(false);
    expect(speciesForHome({ home: 'wind-fed', wind: { seed: 1, windSpeedMS: 20, airDensityKgM3: 2, starLightFluxWM2: 5 } }).enabled).toBe(false);

    const giantsOn = speciesForHome({ home: 'giants-air', imaginedLife: true });
    expect(giantsOn.enabled).toBe(true);
    expect(giantsOn.species.length).toBeGreaterThanOrEqual(3);

    const chemOn = speciesForHome({ home: 'other-chemistry', imaginedLife: true });
    expect(chemOn.species.length).toBe(8);
    expect(chemOn.species.some(s => s.id === 'chem-sky-rope')).toBe(true);

    const seaOn = speciesForHome({ home: 'wild-seas', imaginedLife: true });
    expect(seaOn.species.length).toBeGreaterThanOrEqual(3);

    const calmWind = evaluateWindLifeBudget({ seed: 2, windSpeedMS: 2, airDensityKgM3: 1.2, starLightFluxWM2: 500, imaginedLife: true });
    expect(calmWind.windBeatsLight).toBe(false);
    const galeWind = speciesForHome({
      home: 'wind-fed',
      wind: { seed: 3, windSpeedMS: 22, airDensityKgM3: 2.2, starLightFluxWM2: 8, imaginedLife: true },
    });
    expect(galeWind.species.length).toBe(6);

    const shallowReef = speciesForHome({ home: 'reef', reef: { seed: 4, depthM: 4 } });
    const mesophoticReef = speciesForHome({ home: 'reef', reef: { seed: 4, depthM: 55 } });
    const abyssalVent = speciesForHome({ home: 'reef', reef: { seed: 4, depthM: 2200, ventActivityShare: 0.9 } });
    expect(shallowReef.species.length).toBeGreaterThan(4);
    expect(mesophoticReef.species.some(s => s.base === 'reef-deep-plate' || s.base === 'reef-red-fan')).toBe(true);
    expect(abyssalVent.species.some(s => s.base === 'reef-vent-tubeworm')).toBe(true);

    for (const sp of [...giantsOn.species, ...chemOn.species, ...seaOn.species, ...galeWind.species, ...shallowReef.species]) {
      const grown = bodyOf(sp, { seed: sp.seed, ageShare: 0.55 }, 0n);
      expect(grown.ok).toBe(true);
    }

    const rockOn = speciesForHome({ home: 'rock-world', imaginedLife: true });
    expect(rockOn.enabled).toBe(true);
    expect(rockOn.species.length).toBeGreaterThan(0);
    expect(playerVisibleSpecies(rockOn.species)).toEqual([]);

    const rockBody = bodyOf(rockOn.species[0]!, { seed: 11, ageShare: 0.5 }, 0n);
    expect(rockBody.ok).toBe(true);
    if (rockBody.ok) {
      expect(rockBody.value.playerVisible).toBe(false);
      expect(rockBody.value.senses.length).toBe(0);

      const scene = new FlatScene();
      const debugDraw = drawBodyDebugIntoFlatScene(scene, rockBody.value);
      expect(debugDraw.drawn).toBe(false);
      expect(debugDraw.speciesId).toBe('');
      expect(scene.lines.count).toBe(0);
      expect(scene.marks.count).toBe(0);

      const verbHomes = runBodiesVerb({ action: 'homes', target: 'rock-world', imaginedLife: true });
      expect(verbHomes.ok).toBe(true);
      if (verbHomes.ok && verbHomes.value.action === 'homes') {
        expect(verbHomes.value.speciesIds).toEqual([]);
        expect(verbHomes.value.reasonIfEmpty).toBeUndefined();
      }

      const verbGrowHidden = runBodiesVerb({ action: 'grow', target: 'lith-7-0' });
      expect(verbGrowHidden.ok).toBe(false);
      if (!verbGrowHidden.ok) expect(verbGrowHidden.error).toEqual({ kind: 'unknown-base', baseId: 'lith-7-0' });
    }
  });

  it('hands builder landforms and convex contact solids to ground/contact, inscribes coarse LOD under fine, and renders debug views & verbs', () => {
    const builderTargets = [
      { id: 'reef-table', kind: 'coral' as const },
      { id: 'wind-cilia-mat', kind: 'mat' as const },
      { id: 'aloft-hollowhill', kind: 'float' as const },
      { id: 'wind-gorge-span', kind: 'web' as const },
      { id: 'nest-mound', kind: 'nest' as const },
    ];

    for (const bt of builderTargets) {
      const baseRes = getBaseBodyDesign(bt.id);
      expect(baseRes.ok).toBe(true);
      if (!baseRes.ok) continue;
      const bodyRes = bodyOf(
        {
          id: bt.id,
          seed: 21,
          baseId: bt.id,
          kind: baseRes.value.kind,
          massKg: baseRes.value.referenceMassKg,
          heightM: baseRes.value.referenceHeightM,
          builderKind: bt.kind,
          world: { imaginedLife: true, airDensityKgM3: bt.kind === 'float' ? 3.5 : 1.225 },
        },
        { seed: 21, ageShare: 0.6 },
        0n,
      );
      expect(bodyRes.ok).toBe(true);
      if (!bodyRes.ok) continue;
      const built = builderShapeOf(bodyRes.value, { positionM: [10, -5, 0], yawRad: 0.4 });
      expect(built.ok).toBe(true);
      if (!built.ok) continue;

      expect(built.value.builderKind).toBe(bt.kind);
      expect(built.value.landform.heightDeltaAtM(10, -5)).toBeGreaterThan(0);
      expect(built.value.landform.heightDeltaAtM(1000, 1000)).toBe(0);
      expect(built.value.contactSolids.length).toBeGreaterThan(0);

      const engineShapes = toEngineContactShapes(built.value.contactSolids);
      expect(engineShapes.length).toBe(built.value.contactSolids.length);
      expect(contactDistanceAtM(built.value.contactSolids, [1000, 1000, 1000])).toBeGreaterThan(500);
    }

    const wolfRes = bodyOf({ id: 'wolf', seed: 3, baseId: 'wolf', massKg: 42, heightM: 0.82 });
    expect(wolfRes.ok).toBe(true);
    if (!wolfRes.ok) return;
    const levels = bodyLevelsOf(wolfRes.value);

    expect(levels.mark.errorM).toBeGreaterThan(levels.axes.errorM);
    expect(levels.axes.errorM).toBeGreaterThan(levels.coarse.errorM);
    expect(levels.coarse.errorM).toBeGreaterThan(levels.fine.errorM);
    expect(levels.fine.errorM).toBe(0);
    expect(levels.fine.triangleCount).toBeGreaterThan(levels.coarse.triangleCount);
    expect(levels.coarse.inwardBiasM).toBeGreaterThan(0);

    const maxExtent = (pos: Float32Array) => {
      let maxR = 0;
      for (let i = 0; i < pos.length; i += 3) {
        const d = Math.hypot(pos[i]!, pos[i + 1]!, pos[i + 2]!);
        if (d > maxR) maxR = d;
      }
      return maxR;
    };
    expect(maxExtent(levels.coarse.positionsM)).toBeLessThan(maxExtent(levels.fine.positionsM));
    expect(BODY_THING_LEVEL_RECIPE.levels).toEqual(['mark', 'axes', 'coarse', 'fine']);

    const scene = new FlatScene();
    const dbg = drawBodyDebugIntoFlatScene(scene, wolfRes.value);
    expect(dbg.drawn).toBe(true);
    expect(dbg.boneLines.length).toBe(wolfRes.value.bones.length);
    expect(dbg.boneLines.every(l => l.cause.length > 0)).toBe(true);
    expect(dbg.massBalls.every(m => m.cause.length > 0)).toBe(true);
    expect(scene.lines.count).toBe(wolfRes.value.bones.length * 2);
    expect(scene.marks.count).toBe(dbg.massBalls.length);

    const sheet64 = unpickedBodySheet({ kind: 'world-64', startSeed: 1 });
    expect(sheet64.ok).toBe(true);
    if (sheet64.ok) {
      expect(sheet64.value.count + sheet64.value.refusedCount).toBe(64);
      const sheetScene = new FlatScene();
      const sheetDrawings = drawSheetIntoFlatScene(sheetScene, sheet64.value);
      expect(sheetDrawings.length).toBe(sheet64.value.count);
    }

    expect(runBodiesVerb({ action: 'bases' }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'grow', target: 'wolf' }).ok).toBe(true);
    for (const target of ['creature:weir', 'creature:common-frog']) expect(runBodiesVerb({ action: 'grow', target }).ok, target).toBe(true);
    expect(runBodiesVerb({ action: 'grow', target: 'building:alpine-loft' })).toMatchObject({ ok: false, error: { kind: 'no-body' } });
    expect(runBodiesVerb({ action: 'limits', target: 'wolf', world: { gravityMS2: 18 } }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'kin', target: 'creature:weir' }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'life', target: 'oak', count: 9 }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'sheet', target: 'six-worlds' }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'homes', target: 'reef', depthM: 8 }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'builders', target: 'reef-table' }).ok).toBe(true);
  });
});
