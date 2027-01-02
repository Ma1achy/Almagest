import { describe, expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { BOUGH_TREE_BASE, QUADRUPED_BASE } from '../../../../../src/makers/shared/motion/bases';
import { compileBody, type EnvironmentSpec } from '../../../../../src/makers/shared/motion/record';
import { makeWindField } from '../../../../../src/makers/shared/motion/wind';
import type { Take } from '../../../../../src/universe/address/faces';
import { NONE } from '../../../../../src/universe/common';
import { SECOND, YEAR_S, steps } from '../../../../../src/universe/time/clock';
import { evaluateClothAt, type ClothSpec } from '../../../../../src/engine/simulate/motion/cloth';
import { evaluateCrowdAt, evaluateBellAt, type CrowdSpec } from '../../../../../src/engine/simulate/motion/crowd';
import { evaluatePieceAt, pieceContactEvents, rockFallSpecs } from '../../../../../src/engine/simulate/motion/pieces';
import { poseBodyAt } from '../../../../../src/engine/simulate/motion/pose';
import { evaluateWaterAt, type WaterSurfaceSpec } from '../../../../../src/engine/simulate/motion/water';
import { worldParticleSources } from '../../../../../src/engine/simulate/motion/births';
import bodyMotionPlug from '../../../../../src/engine/simulate/motion/plug';
import {
  buildMotionScenario,
  FILM_SCENARIOS,
  measureMotionScenario,
  PROOF_SCENARIOS,
} from '../../../../../src/engine/render/motion/bench';
import { renderMotionVectorImage, summarizeMotionGrid } from '../../../../../src/engine/render/motion/overlay';
import motionRenderPlug from '../../../../../src/engine/render/motion/plug';
import { renderMotionReference } from '../../../../../src/engine/render/motion/reference';
import { parse as parseCliVerb } from '../../../../../src/ui/verbs.mjs';
import { valueOf } from '../../../names/value';

describe('unified motion proofs (herd, canopy-gale, coupled-rail, rock-fall)', () => {
  it.each(PROOF_SCENARIOS)('proves determinism and < 0.1 px motion vector accuracy for %s', name => {
    const m = valueOf(measureMotionScenario(name, { seed: 42, moment: steps(5.2), width: 128, height: 80, shutterS: 1 / 30 }));
    expect(m.deterministic).toBe(true);
    expect(m.maxMotionErrorPx).toBeLessThan(0.1);
    expect(m.vectors.movingPixels).toBeGreaterThan(20);
    expect(m.counts.totalVertices).toBeGreaterThan(40);
    expect(m.particleSourceCount).toBeGreaterThan(0);
  });

  it('jumps 1000 years and back in any order for cloth, water, pieces, coupled rail, and crowds', () => {
    const t0 = steps(11.25);
    const far = BigInt(1000 * YEAR_S) * SECOND;
    const wind = makeWindField({ speedMps: 11, yawRad: 0.4, roughness: 0.2, seed: 17 });
    const env: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM: () => 0, windSpeedMps: 11, windYawRad: 0.4, seed: 17 };

    const clothSpec: ClothSpec = {
      id: 'sail', originM: [0, 0, 2], widthM: 2, heightM: 1.2, cols: 10, rows: 6,
      yawRad: 0.2, pinMode: 'left', arealMassKgM2: 0.2, bendingStiffnessNm: 0.015, dampingRatio: 0.18, seed: 3,
    };
    const c0 = valueOf(evaluateClothAt(clothSpec, wind, env, t0));
    const cFar = valueOf(evaluateClothAt(clothSpec, wind, env, t0 + far));
    const cNext = valueOf(evaluateClothAt(clothSpec, wind, env, t0 + far + steps(0.15)));
    expect(valueOf(evaluateClothAt(clothSpec, wind, env, t0)).positionsM).toEqual(c0.positionsM);
    expect(Math.hypot(cNext.positionsM[27]! - cFar.positionsM[27]!, cNext.positionsM[28]! - cFar.positionsM[28]!)).toBeGreaterThan(1e-3);

    const waterSpec: WaterSurfaceSpec = {
      id: 'sea', originM: [0, 0, 0], widthM: 12, lengthM: 12, cols: 8, rows: 8,
      depthM: 5, windSpeedMps: 9, windYawRad: 0.3, fetchM: 400, gravityMps2: 9.81, seed: 9,
    };
    const w0 = valueOf(evaluateWaterAt(waterSpec, t0));
    const wFar = valueOf(evaluateWaterAt(waterSpec, t0 + far));
    const wNext = valueOf(evaluateWaterAt(waterSpec, t0 + far + steps(0.2)));
    expect(valueOf(evaluateWaterAt(waterSpec, t0)).positionsM).toEqual(w0.positionsM);
    expect(Math.abs(wNext.positionsM[2]! - wFar.positionsM[2]!)).toBeGreaterThan(1e-3);

    const rocks = valueOf(rockFallSpecs({
      id: 'fall', count: 6, ridgeOriginM: [-4, 0, 3], ridgeSpanM: [1, 2, 0.4],
      slopeNormal: [0.35, 0, 0.936], slopeOriginM: [0, 0, 0],
      releaseMoment: t0 - steps(1.1), releaseSpreadS: 0.3,
      radiusRangeM: [0.18, 0.36], restitution: 0.45, friction: 0.5, seed: 5,
    }));
    const events = valueOf(pieceContactEvents(rocks[0]!, env, t0 + steps(3)));
    expect(events.length).toBeGreaterThan(0);
    const r0 = valueOf(evaluatePieceAt(rocks[0]!, env, wind, t0));
    expect(valueOf(evaluatePieceAt(rocks[0]!, env, wind, t0 + steps(50))).positionM).not.toEqual(r0.positionM);
    expect(valueOf(evaluatePieceAt(rocks[0]!, env, wind, t0)).positionM).toEqual(r0.positionM);
  });

  it('never freezes far crowds or far swaying woods while using fewer steps at distance', () => {
    const tA = steps(8.0), tB = steps(8.25);
    const crowdSpec: CrowdSpec = {
      id: 'far-school', mode: 'school', count: 60, centerM: [0, 0, 2], headingRad: 0, spreadM: [4, 3, 1.5],
      bodyLengthM: 0.24, cruiseSpeedMps: 2.2, burstSpeedMps: 5, gravityMps2: 9.81, seed: 21,
      hunter: { originM: [-4, 0, 2], velocityMps: [4, 0, 0], startMoment: tA - steps(0.5), fearRadiusM: 2.5 },
    };
    const nearA = valueOf(evaluateCrowdAt(crowdSpec, tA, { distanceM: 4, focalPx: 700 }));
    const farA = valueOf(evaluateCrowdAt(crowdSpec, tA, { distanceM: 900, focalPx: 700 }));
    const farB = valueOf(evaluateCrowdAt(crowdSpec, tB, { distanceM: 900, focalPx: 700 }));
    expect(farA.level.level).toBe('mark');
    expect(farA.workEvaluations).toBeLessThan(nearA.workEvaluations);
    let moved = 0;
    for (let i = 0; i < farA.members.length; i++) {
      const a = farA.members[i]!.positionM, b = farB.members[i]!.positionM;
      if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > 0.05) moved++;
    }
    expect(moved).toBe(farA.members.length);

    const boughBody = valueOf(compileBody(BOUGH_TREE_BASE));
    const gale = makeWindField({ speedMps: 14, yawRad: 0.25, roughness: 0.25, seed: 7 });
    const env: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM: () => 0, windSpeedMps: 14, windYawRad: 0.25, seed: 7 };
    const way = { kind: 'still' as const, atM: [0, 0] as [number, number], yawRad: 0 };
    const markA = poseBodyAt(boughBody, way, env, tA, { wind: gale, level: 'mark' });
    const markB = poseBodyAt(boughBody, way, env, tB, { wind: gale, level: 'mark' });
    const tipDistM = Math.hypot(
      markB.joints[0]!.worldEndM[0] - markA.joints[0]!.worldEndM[0],
      markB.joints[0]!.worldEndM[1] - markA.joints[0]!.worldEndM[1],
      markB.joints[0]!.worldEndM[2] - markA.joints[0]!.worldEndM[2],
    );
    expect(markA.cost.oscillatorModes).toBe(1);
    expect(tipDistM).toBeGreaterThan(1e-4);
  });

  it.each(FILM_SCENARIOS)('recreates old moving film %s (#95)', name => {
    const built = buildMotionScenario(name, { seed: 42, moment: steps(4.5), width: 96, height: 64 });
    const rendered = valueOf(renderMotionReference(built.scene, built.switches));
    expect(rendered.output.counts.rasterPixelsHit, name).toBeGreaterThan(50);
  });

  it('validates JellyDynamics veils, GroupDynamics hunter parting, grazing reach, and world-born particles (#95/#96)', async () => {
    const bellSpec = {
      id: 'j', originM: [0, 0, 1.3] as const, upDir: [0, 0, 1] as const, widthM: 0.42, fineness: 0.52,
      fluidDensityKgM3: 1025, tentacleCount: 12, tentacleLengthM: 0.6, tentacleSegments: 8, seed: 3,
    };
    const bellA = valueOf(evaluateBellAt(bellSpec, steps(2.0)));
    const bellB = valueOf(evaluateBellAt(bellSpec, steps(2.9)));
    expect(Math.abs(bellA.contraction - bellB.contraction)).toBeGreaterThan(0.05);
    expect(bellA.veils?.length).toBe(4);
    for (const veil of bellA.veils ?? []) expect(veil.length).toBeGreaterThanOrEqual(4);
    let minRimR = 1e9;
    let maxRimR = 0;
    let minAspect = 1e9;
    for (let k = 0; k < 24; k++) {
      const bell = valueOf(evaluateBellAt(bellSpec, steps(k * 0.25)));
      for (let r = 1; r < bell.rimProfile.length; r++) {
        expect(bell.rimProfile[r]![1]).toBeLessThan(bell.rimProfile[r - 1]![1]);
      }
      const rim = bell.rimProfile[bell.rimProfile.length - 1]!;
      const aspect = Math.abs(rim[1]) / (2 * rim[0]);
      minRimR = Math.min(minRimR, rim[0]);
      maxRimR = Math.max(maxRimR, rim[0]);
      minAspect = Math.min(minAspect, aspect);
      expect(aspect).toBeLessThan(0.88);
    }
    expect(minAspect).toBeLessThan(0.42);
    expect(maxRimR - minRimR).toBeGreaterThan(0.04);

    const orbitFlock: CrowdSpec = {
      id: 'wheel-flock', mode: 'flock', count: 40, centerM: [0, 0, 22], headingRad: 0, spreadM: [8, 6, 3],
      bodyLengthM: 0.4, bodyMassKg: 0.25, wingSpanM: 0.65, wingAreaM2: 0.068, cruiseSpeedMps: 12, burstSpeedMps: 17,
      gravityMps2: 9.81, seed: 5, orbitRadiusM: 32,
    };
    const f1 = valueOf(evaluateCrowdAt(orbitFlock, steps(1.0)));
    const f4 = valueOf(evaluateCrowdAt(orbitFlock, steps(4.0)));
    const avgOf = (s: typeof f1) => {
      const inv = 1 / s.members.length;
      return [
        s.members.reduce((a, m) => a + m.positionM[0], 0) * inv,
        s.members.reduce((a, m) => a + m.positionM[1], 0) * inv,
      ] as const;
    };
    const c1 = avgOf(f1);
    const c4 = avgOf(f4);
    expect(Math.hypot(c4[0], c4[1])).toBeGreaterThan(22);
    expect(Math.hypot(c4[0], c4[1])).toBeLessThan(48);
    expect(Math.abs(Math.atan2(c4[1], c4[0]) - Math.atan2(c1[1], c1[0]))).toBeGreaterThan(0.6);

    const partSpec: CrowdSpec = {
      id: 'part-school', mode: 'school', count: 60, centerM: [0, 0, 1.8], headingRad: 0, spreadM: [1.8, 1.4, 0.7],
      bodyLengthM: 0.22, cruiseSpeedMps: 0.8, burstSpeedMps: 3.2, gravityMps2: 9.81, seed: 11,
      hunter: { originM: [-2.0, 0, 1.8], velocityMps: [2.6, 0, 0], startMoment: steps(0.6), fearRadiusM: 1.5 },
    };
    const calm = valueOf(evaluateCrowdAt({ ...partSpec, hunter: undefined }, steps(2.4), { distanceM: 4, focalPx: 700 }));
    const struck = valueOf(evaluateCrowdAt(partSpec, steps(2.4), { distanceM: 4, focalPx: 700 }));
    const maxAlarm = Math.max(...struck.members.map(m => m.alarm));
    const maxDeltaM = Math.max(...struck.members.map((m, i) => Math.hypot(
      m.positionM[0] - calm.members[i]!.positionM[0],
      m.positionM[1] - calm.members[i]!.positionM[1],
      m.positionM[2] - calm.members[i]!.positionM[2],
    )));
    expect(maxAlarm).toBeGreaterThan(0.15);
    expect(maxDeltaM).toBeGreaterThan(0.25);

    const quadBody = valueOf(compileBody(QUADRUPED_BASE));
    const grazeEnv: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM: () => 0, windSpeedMps: 1, windYawRad: 0, seed: 1 };
    const grazeWay = { kind: 'pieces' as const, originMoment: 0n, waypoints: [{ atS: 0, posM: [0, 0] as const, pauseS: 4, grazeShare: 1 }] as const };
    const grazePose = poseBodyAt(quadBody, grazeWay, grazeEnv, steps(2.0));
    const headJoint = grazePose.joints.find(j => j.id === 'head')!;
    expect(headJoint.worldEndM[2]).toBeLessThan(0.45);
    for (const j of grazePose.joints) expect(j.limitMarginRad).toBeGreaterThanOrEqual(-1e-3);

    const parsedFlags = parseCliVerb(['motion', 'proof', 'herd', '--no-shadows', '--no-blur', '--width', '64', '--height', '48']);
    expect(parsedFlags.flags['no-shadows']).toBe(true);
    expect(parsedFlags.flags['no-blur']).toBe(true);

    const missing = failed({ kind: 'part-not-in-yet', what: 'particles face' });
    const absentTake = (async () => missing) as unknown as Take;
    const res = await worldParticleSources(absentTake, { address: 'test', moment: steps(1) }, { direction: [1, 0, 0], cellM: 1 }, 5);
    expect(res).toEqual(missing);
  });

  it('answers motion verb, why, doctor, ground.motion field, and motion-vector overlay', async () => {
    const emptyTake = (async () => failed({ kind: 'part-not-in-yet', what: 'none' })) as unknown as Take;
    const askBase = { address: null, flags: { width: '96', height: '64' }, moment: steps(5.2), seed: 42, how: NONE, take: emptyTake };

    const whyRes = await motionRenderPlug.verbs![0]!.answer({ ...askBase, args: ['why', 'coupled-rail'] });
    expect(whyRes.ok).toBe(true);
    const vecRes = await motionRenderPlug.verbs![0]!.answer({ ...askBase, args: ['vectors', 'rock-fall'] });
    expect(vecRes.ok).toBe(true);
    const partRes = await motionRenderPlug.verbs![0]!.answer({ ...askBase, args: ['particles', 'rock-fall'] });
    expect(partRes.ok).toBe(true);
    const badRes = await motionRenderPlug.verbs![0]!.answer({ ...askBase, args: ['proof', 'unknown'] });
    expect(badRes.ok).toBe(false);

    const health = await motionRenderPlug.doctor!({ address: null, moment: steps(5.2), seed: 42, how: NONE });
    expect(health?.state).toBe('healthy');

    const built = buildMotionScenario('runner', { seed: 42, moment: steps(4.2), width: 96, height: 64 });
    const rendered = valueOf(renderMotionReference(built.scene, built.switches));
    const summary = summarizeMotionGrid(rendered.output.surfaceHits);
    const rgba = renderMotionVectorImage(rendered.output.surfaceHits, 6);
    expect(summary.movingPixels).toBeGreaterThan(20);
    expect(rgba.length).toBe(96 * 64 * 4);

    const fields = await bodyMotionPlug.fields!.open();
    expect(fields[0]!.id).toBe('ground.motion');
    expect(fields[0]!.unit).toBe('m/s');
    const worldTake = (async (name: string) => {
      if (name === 'ground') return succeeded({ of: async () => succeeded({ radiusM: 6.371e6, at: () => succeeded({ reliefM: 12, figureRiseM: 0 }) }) });
      if (name === 'weather') return succeeded({ of: async () => succeeded({ at: () => succeeded({ pressurePa: 101325, temperatureK: 288, wind: { velocityMS: [0, 9, 0], roughnessM: 0.08 } }) }) });
      if (name === 'planet') return succeeded({ of: async () => succeeded({ gravityMS2: 9.81, airShares: { o2: 0.21 } }) });
      return failed({ kind: 'part-not-in-yet', what: name });
    }) as unknown as Take;
    const sampler = await fields[0]!.from!({ address: 'world:1', moment: steps(4) }, worldTake);
    expect(sampler.ok).toBe(true);
    if (sampler.ok) {
      const value = sampler.value({ body: () => ({ radius: 6.371e6 }), point: { dir: [1, 0, 0], groundLevel: 10 } } as never);
      expect(typeof value).toBe('number');
      expect(value as number).toBeGreaterThan(1);
    }
  });
});
