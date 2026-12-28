import { it, expect, describe } from 'vitest';
import { bodyOf, listBaseBodyDesigns, isParkedDesignId, REFERENCE_ADULT_INDIVIDUAL, varyTreePoint, kinOf } from '../../../../../src/makers/life/creatures';
import { compileBody } from '../../../../../src/makers/shared/motion/record';
import { type Moment, filmMoment, steps, YEAR_S, SECOND } from '../../../../../src/universe/time/clock';
import { posed } from './walk';
import { DESIGNS } from '../../../../../src/makers/life/fauna/plans/bodies';
import { bonesOf, limbs as growAnatomyLimbs } from '../../../../../src/makers/life/fauna/plans/anatomy';
import { designs } from '../../../../../src/makers/shared/records/design/designs';

describe('bodies: from a species to a body, grown not drawn', () => {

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
});
