import { describe, it, expect } from 'vitest';
import type { Spec } from '../../../../../src/universe/systems/record';
import { systemAt, momentAtAgeMyr, bareHistoryEpochs } from '../../../../../src/universe/births/face';
import { birthRecordFromHostDisc, fieldDiscFromHostDisc, boiledRowFromHostDisc, beltsRecordFromSnapshot } from '../../../../../src/kinds/cosmos/birth-disc/from-birth';
import { recordOf } from '../../../../../src/makers/cosmos/discs/planet-forming-disc';
import { FieldRows, fieldNumbers, fieldRows } from '../../../../../src/kinds/cosmos/birth-disc/belts/rows';
import { formationHappenings } from '../../../../../src/makers/shared/happenings/births';

describe('young discs, <5 Myr rule, published disc fractions, grains, boiled proplyds, and young-disc bridge', () => {
  it('ensures every star under 5 Myr either has a disc or states an explicit physical reason why not', () => {
    const validReasons = new Set(['close-companion', 'photoevaporated', 'early-dispersal', 'remnant-stripped']);
    let withDisc = 0;
    let explainedWithout = 0;
    for (let i = 0; i < 400; i++) {
      const ageGyr = 0.0001 + (i % 48) * 0.0001;
      const spec: Spec = {
        seed: 2000 + i * 13,
        mass: 0.2 + (i % 12) * 0.25,
        age: ageGyr,
        metals: ((i % 5) - 2) * 0.15,
        ...(i % 11 === 0 ? { crowd: 24 } : {}),
        ...(i % 29 === 0 ? { dead: 14 } : {}),
      };
      const res = systemAt(spec, 0n);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      expect(res.value.ageMyr).toBeLessThan(5);
      expect(res.value.stage).not.toBe('finished');
      for (const d of res.value.discs) {
        if (d.hasDisc) {
          expect(d.alive).toBe(true);
          expect(d.noDiscReason).toBeNull();
          withDisc++;
        } else {
          expect(d.alive).toBe(false);
          expect(d.noDiscReason).not.toBeNull();
          expect(validReasons.has(d.noDiscReason!)).toBe(true);
          explainedWithout++;
        }
      }
    }
    expect(withDisc).toBeGreaterThan(150);
    expect(explainedWithout).toBeGreaterThan(40);
  });

  it('matches published disc survival fractions by age, stellar mass, and OB-cluster FUV boiling', () => {
    const fractionAt = (massSuns: number, ageMyr: number, crowd = 8, count = 320) => {
      let alive = 0;
      for (let i = 0; i < count; i++) {
        const res = systemAt({ seed: 9000 + i * 17, mass: massSuns, age: ageMyr / 1000, metals: 0, stars: 1, crowd }, 0n);
        if (res.ok && res.value.discs[0]?.alive) alive++;
      }
      return alive / count;
    };

    const sun05 = fractionAt(1.0, 0.5);
    const sun2 = fractionAt(1.0, 2.0);
    const sun5 = fractionAt(1.0, 5.0);
    const sun12 = fractionAt(1.0, 12.0);
    expect(sun05).toBeGreaterThan(0.75);
    expect(sun2).toBeGreaterThan(0.42);
    expect(sun2).toBeLessThan(0.68);
    expect(sun5).toBeGreaterThan(0.12);
    expect(sun5).toBeLessThan(0.32);
    expect(sun12).toBeLessThan(0.08);

    const lowMass10 = fractionAt(0.3, 10.0);
    const highMass2 = fractionAt(2.4, 2.0);
    expect(lowMass10).toBeGreaterThan(0.14);
    expect(lowMass10).toBeLessThan(0.36);
    expect(highMass2).toBeLessThan(sun2);

    const orionCluster2 = fractionAt(1.0, 2.0, 25);
    expect(orionCluster2).toBeLessThan(sun2 * 0.7);
  });

  it('grows larger sticky icy pebbles outside the snow line, settles pebbles thinner than gas, and bridges to kinds/cosmos/planet-forming-disc', () => {
    let checkedGaps = 0;
    let checkedSnowJump = 0;
    for (let seed = 1; seed <= 160; seed++) {
      const res = systemAt({
        kind: 'spec',
        spec: { seed, mass: 1.0, age: 0.001, metals: 0.2, stars: 1 },
        environment: {
          hotStar: { massSuns: 30, luminositySuns: 1.2e5, ionizingPhotonsPerS: 3e48, distancePc: 0.44, direction: [0.6, 0.8, 0] },
        },
      }, 0n);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      const d = res.value.discs[0]!;
      if (!d.alive) continue;
      const inGapTrough = d.gaps.some(g => Math.abs(g.radiusAu - d.grainsAtSnowLine.radiusAu) < 0.75 * g.widthAu);
      if (!inGapTrough && d.innerEdgeAu < 0.5 * d.iceLinesAu.water && d.grainsAtSnowLine.radiusAu < 0.85 * d.gasOuterAu) {
        expect(d.grainsAtSnowLine.maxGrainRadiusMm).toBeGreaterThan(d.grainsAt1Au.maxGrainRadiusMm);
        checkedSnowJump++;
      }
      expect(d.grainsAtSnowLine.pebbleScaleHeightAu).toBeLessThan(d.grainsAtSnowLine.gasScaleHeightAu);
      expect(d.grainsAtSnowLine.smallDustScaleHeightAu).toBeLessThanOrEqual(d.grainsAtSnowLine.gasScaleHeightAu);

      const birthRec = birthRecordFromHostDisc(d);
      expect(recordOf(birthRec)).toHaveLength(54);
      expect(recordOf(birthRec).every(Number.isFinite)).toBe(true);
      expect(birthRec.flow).toBeUndefined();
      const fieldRec = fieldDiscFromHostDisc(d);
      expect(fieldNumbers(fieldRec).length).toBe(41 + 4 * fieldRec.gaps.length);
      const origin = [0, 0, 0] as [number, number, number];
      const { data } = fieldRows(fieldRec, [0.45, 0.55, 0.65], false,
        { near: origin, away: 0, right: origin, up: origin, fwd: origin, pixel: 1, width: 1, height: 1 });
      const gapSlot = FieldRows.float('gaps');
      for (const [index, gap] of d.gaps.slice(0, fieldRec.gaps.length).entries()) {
        const i = gapSlot + 4 * index;
        expect(data[i]).toBe(Math.fround(gap.radiusAu));
        expect(data[i + 2]).toBe(Math.fround(1 - gap.depthShare));
        expect(data[i + 3]).toBe(Math.fround(1 - (gap.depthShare + gap.pebbleExtraDepthShare)));
      }

      const boiledRow = boiledRowFromHostDisc(d);
      expect(boiledRow).not.toBeNull();
      expect(boiledRow).toHaveLength(16);
      expect(d.boiled!.awayFromHotStar[0] * 0.6 + d.boiled!.awayFromHotStar[1] * 0.8).toBeCloseTo(-1, 6);

      if (d.gaps.length > 0) checkedGaps++;
    }
    expect(checkedGaps).toBeGreaterThan(5);
    expect(checkedSnowJump).toBeGreaterThan(15);

    const matureWithBelts = systemAt({ seed: 79, mass: 1.0, age: 0.02, metals: 0.12 }, 0n);
    expect(matureWithBelts.ok).toBe(true);
    if (matureWithBelts.ok && matureWithBelts.value.debrisBelts.length > 0) {
      const beltsRec = beltsRecordFromSnapshot(matureWithBelts.value);
      expect(beltsRec).not.toBeNull();
      expect(beltsRec!.belts[0]).toHaveLength(16);
    }
  });
});

describe('formation events, thrown-out worlds, and causal rings', () => {
  it('hands dated events to exp/happenings and bare-history and tracks thrown-out worlds through ejection', () => {
    let foundEjection = false;
    for (let seed = 1; seed < 80; seed++) {
      const today = systemAt({ seed, mass: 1.1, age: 4.5, metals: 0.25 }, 0n);
      if (!today.ok || today.value.thrownOut.length === 0) continue;
      foundEjection = true;
      const ej = today.value.thrownOut[0]!;
      expect(ej.stateAtMoment).toBe('ejected');

      const before = systemAt({ seed, mass: 1.1, age: 4.5, metals: 0.25 }, momentAtAgeMyr(today.value.birthMoment, 0.5 * today.value.discs[0]!.lifetimeMyr));
      expect(before.ok).toBe(true);
      if (before.ok) {
        expect(before.value.thrownOut[0]!.stateAtMoment).toBe('growing');
        expect(before.value.system.bodies.some(b => b.id === ej.id)).toBe(true);
      }
      expect(today.value.system.bodies.some(b => b.id === ej.id)).toBe(false);

      const haps = formationHappenings(today.value.address, today.value.events);
      expect(haps.length).toBe(today.value.events.length);
      expect(haps.some(h => h.id.includes('birth:eject:'))).toBe(true);
      for (const h of haps) {
        expect(h.start <= h.peak).toBe(true);
        expect(h.peak <= h.end).toBe(true);
      }
      const epochs = bareHistoryEpochs(today.value.birthMoment, today.value.discs, today.value.settledAgeMyr, 4500);
      expect(epochs.map(e => e.stage)).toEqual(['cloud', 'falling-gas', 'disc', 'belts', 'finished']);
      break;
    }
    expect(foundEjection).toBe(true);
  });

  it('derives ring causes, matter shares, moon Lindblad gaps and spiral waves, spokes, and Laplace tilts', () => {
    let totalRings = 0;
    let withResonance = 0;
    const causesSeen = new Set<string>();
    for (let seed = 1; seed <= 120; seed++) {
      const res = systemAt({ seed, mass: 1.0, age: 4.2, metals: 0.1 }, 0n);
      if (!res.ok) continue;
      for (const r of res.value.rings) {
        totalRings++;
        causesSeen.add(r.cause);
        const matterSum = r.matter.waterIceShare + r.matter.silicateRockShare + r.matter.organicSootShare;
        expect(matterSum).toBeCloseTo(1, 10);
        expect(r.massKg).toBeGreaterThan(0);
        expect(r.tilt.laplaceRadiusM).toBeGreaterThan(0);
        if (r.features.some(f => f.kind === 'gap' || f.kind === 'density-wave')) withResonance++;
      }
    }
    expect(totalRings).toBeGreaterThan(25);
    expect(withResonance).toBeGreaterThan(3);
    expect(causesSeen.size).toBeGreaterThanOrEqual(2);
  });
});
