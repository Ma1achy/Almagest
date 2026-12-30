import { describe, expect, it } from 'vitest';
import { parsecM, solarRadiusM } from '../../../../../../src/core/physics/constants';
import { failed, succeeded } from '../../../../../../src/core/result';
import type { StarCell, StellarBranches, TreeStar } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/gives';
import {
  angularDiameterRad,
  diameterPixels,
  evaluateAngularDetail,
  pickCandidate,
  pointToDiscShare,
} from '../../../../../../src/engine/render/camera/flight/lens/angular';
import { walkStarCone } from '../../../../../../src/engine/render/camera/flight/lens/cone';
import { glassResolution } from '../../../../../../src/engine/render/camera/flight/lens/glass';
import {
  foregroundGrid,
  planStretches,
  stretchForDepth,
} from '../../../../../../src/engine/render/camera/flight/lens/stretches';

function makeSyntheticTree(): StellarBranches {
  const mkStar = (idx: number, atPc: [number, number, number], lightLsunR: number, massSun = 1): TreeStar => ({
    address: `10/273/448/247/0>4/0/0/0/${idx}`,
    place: [4, 0, 0, 0, idx],
    atPc,
    massSun,
    ageGyr: 4.5,
    ironDex: 0,
    lightLsunR,
  });

  const nearStars = [
    mkStar(1, [0, 0, -3.62], 1.2, 1.0),
    mkStar(2, [0.02, -0.01, -3.7], 0.8, 0.9),
  ];
  const farStars = [
    mkStar(3, [0, 0, -300], 2.5, 1.3),
    mkStar(4, [0.05, 0.02, -302], 1.5, 1.1),
  ];
  const offAxisStars = [
    mkStar(5, [500, 500, -100], 10, 2.0),
  ];

  const leaf = (level: number, cell: [number, number, number], atPc: [number, number, number], edgePc: number, rows: TreeStar[]): StarCell => ({
    level,
    cell,
    atPc,
    edgePc,
    count: rows.length,
    massSun: rows.reduce((s, r) => s + r.massSun, 0),
    lightLsunR: rows.reduce((s, r) => s + r.lightLsunR, 0),
    drifter: () => failed({ kind: 'nothing-there', address: 'test', what: 'drifter' }),
    children: () => [],
    stars: () => rows,
    resolved: () => rows,
  });

  const cNear = leaf(2, [0, 0, -1], [0, 0, -3.65], 2, nearStars);
  const cFar = leaf(2, [0, 0, -150], [0, 0, -301], 10, farStars);
  const cOff = leaf(2, [50, 50, -10], [500, 500, -100], 20, offAxisStars);

  const root: StarCell = {
    level: 1,
    cell: [0, 0, 0],
    atPc: [0, 0, -150],
    edgePc: 1200,
    count: cNear.count + cFar.count + cOff.count,
    massSun: cNear.massSun + cFar.massSun + cOff.massSun,
    lightLsunR: cNear.lightLsunR + cFar.lightLsunR + cOff.lightLsunR,
    drifter: () => failed({ kind: 'nothing-there', address: 'test', what: 'drifter' }),
    children: () => [cNear, cFar, cOff],
    stars: () => [],
    resolved: () => [],
  };

  const all = [...nearStars, ...farStars, ...offAxisStars];
  return {
    count: root.count,
    massSun: root.massSun,
    lightLsunR: root.lightLsunR,
    cells: [root],
    regions: () => ({ ok: true, value: [] }),
    clusters: [],
    block: () => succeeded({ count: all.length, massSun: root.massSun, lightLsunR: root.lightLsunR, stars: all }),
    star: address => {
      const hit = all.find(s => s.address === address);
      return hit ? succeeded(hit) : failed({ kind: 'nothing-there', address, what: 'star' });
    },
    drifter: address => failed({ kind: 'nothing-there', address, what: 'drifter' }),
  };
}

describe('Ray stretches and coarse foreground grid', () => {
  it('follows the 2 deg, 0.2 deg and 20 arcsec foreground grid rules', () => {
    expect(foregroundGrid((10 * Math.PI) / 180)).toEqual({ grid: 0, raysPerNode: 1, mode: 'full' });
    expect(foregroundGrid((1 * Math.PI) / 180)).toEqual({ grid: 33, raysPerNode: 8, mode: 'grid' });
    expect(foregroundGrid((0.1 * Math.PI) / 180)).toEqual({ grid: 9, raysPerNode: 8, mode: 'grid' });
    expect(foregroundGrid(1e-5)).toEqual({ grid: 1, raysPerNode: 8, mode: 'single' });
  });

  it('covers [near, far] contiguously with intervening bodies preserved and < 0.001 px error on the target', () => {
    const distance300PcM = 300 * parsecM;
    const moonDistM = 384_400_000;
    const nextStarM = 3.62 * parsecM;
    const stretches = planStretches({
      nearM: 1,
      farM: 1e21,
      targetM: distance300PcM,
      targetRadiusM: solarRadiusM,
      focalPx: 1e14,
      widthPx: 1600,
      heightPx: 1600,
      intervening: [
        { distanceM: moonDistM, radiusM: 1_737_400, label: 'moon' },
        { distanceM: nextStarM, radiusM: solarRadiusM, label: 'next-star' },
      ],
    });

    expect(stretches[0]!.nearM).toBe(1);
    expect(stretches.at(-1)!.farM).toBe(1e21);
    for (let i = 1; i < stretches.length; i++) {
      expect(stretches[i]!.nearM).toBeCloseTo(stretches[i - 1]!.farM, 6);
    }
    const moonStretch = stretchForDepth(stretches, moonDistM);
    const nextStretch = stretchForDepth(stretches, nextStarM);
    const targetStretch = stretchForDepth(stretches, distance300PcM);
    expect(moonStretch?.role).toBe('intervening');
    expect(nextStretch?.role).toBe('intervening');
    expect(targetStretch?.role).toBe('target');
    expect(targetStretch!.worstErrorPx).toBeLessThan(0.001);
  });

  it('needs only about six geometric stretches from planet cloud tops (10 km) to the galaxy edge (1e21 m)', () => {
    const stretches = planStretches({
      nearM: 1e4,
      farM: 1e21,
      targetM: 300 * parsecM,
      focalPx: 1e10,
      widthPx: 1600,
      heightPx: 1600,
    });
    expect(stretches.length).toBeLessThanOrEqual(9);
  });
});

describe('Angular-size detail, point-to-disc handover and cone star walk', () => {
  it('opens a star from point to disc at 2 px while conserving total flux identically', () => {
    for (const px of [0.1, 1.9, 2.0, 2.25, 2.5, 2.9, 3.0, 20]) {
      const share = pointToDiscShare(px, 2);
      expect(share.pointShare + share.discShare).toBeCloseTo(1, 12);
    }
    expect(pointToDiscShare(1.5, 2)).toEqual({ pointShare: 1, discShare: 0 });
    expect(pointToDiscShare(3.5, 2)).toEqual({ pointShare: 0, discShare: 1 });

    const d300M = 300 * parsecM;
    const angle = angularDiameterRad(solarRadiusM, d300M);
    const focalPoint = 1 / angle;
    const focalDisc = 4 / angle;
    const focalLoops = 200 / angle;

    const unlimitedAt = (f: number) => {
      const r = glassResolution(f, { preset: 'unlimited' });
      if (!r.ok) throw new Error(r.error.say);
      return r.value;
    };

    expect(evaluateAngularDetail('star', solarRadiusM, d300M, focalPoint, unlimitedAt(focalPoint)).stage).toBe('point');
    expect(evaluateAngularDetail('star', solarRadiusM, d300M, focalDisc, unlimitedAt(focalDisc)).stage).toBe('disc');
    expect(evaluateAngularDetail('star', solarRadiusM, d300M, focalLoops, unlimitedAt(focalLoops)).stage).toBe('surface');

    const eyeAtDisc = glassResolution(focalDisc, { preset: 'eye' });
    expect(eyeAtDisc.ok).toBe(true);
    if (eyeAtDisc.ok) {
      const blurred = evaluateAngularDetail('star', solarRadiusM, d300M, focalDisc, eyeAtDisc.value);
      expect(blurred.glassLimited).toBe(true);
      expect(blurred.stage).toBe('point');
    }
    expect(diameterPixels(solarRadiusM, d300M, focalDisc)).toBeCloseTo(4, 9);
  });

  it('picks the smallest resolved disc over 2 px under the cursor, else brightest point within 8 px', () => {
    const pickedDisc = pickCandidate([
      { id: 'galaxy', xPx: 100, yPx: 100, diameterPx: 400, apparentFlux: 100 },
      { id: 'star', xPx: 102, yPx: 101, diameterPx: 8, apparentFlux: 5 },
      { id: 'faint-point', xPx: 100, yPx: 100, diameterPx: 0.2, apparentFlux: 1000 },
    ], 101, 100);
    expect(pickedDisc?.id).toBe('star');

    const pickedPoint = pickCandidate([
      { id: 'dim', xPx: 101, yPx: 100, diameterPx: 0.5, apparentFlux: 1 },
      { id: 'bright', xPx: 105, yPx: 100, diameterPx: 0.3, apparentFlux: 12 },
      { id: 'too-far', xPx: 120, yPx: 100, diameterPx: 0.3, apparentFlux: 999 },
    ], 100, 100);
    expect(pickedPoint?.id).toBe('bright');
  });

  it('walks stars along the viewing cone from both inside and 3 Mpc outside without a distance cutoff and conserves light', () => {
    const branches = makeSyntheticTree();
    const axes: readonly [[number, number, number], [number, number, number], [number, number, number]] = [
      [1, 0, 0], [0, 1, 0], [0, 0, 1],
    ];

    const insideNarrow = walkStarCone(branches, {
      eyePc: [0, 0, 0],
      axes,
      focalPx: 1e13,
      widthPx: 1600,
      heightPx: 1600,
    });
    expect(insideNarrow.stars.map(s => s.address)).toContain('10/273/448/247/0>4/0/0/0/1');
    expect(insideNarrow.stars.map(s => s.address)).toContain('10/273/448/247/0>4/0/0/0/3');
    expect(insideNarrow.stars.map(s => s.address)).not.toContain('10/273/448/247/0>4/0/0/0/5');
    expect(insideNarrow.discStars).toBeGreaterThanOrEqual(2);
    expect(insideNarrow.openSystems).toBeGreaterThanOrEqual(2);
    expect(insideNarrow.totalConeLightLsunR).toBeCloseTo(
      insideNarrow.resolvedLightLsunR + insideNarrow.unresolvedLightLsunR,
      10,
    );

    const outside3Mpc = walkStarCone(branches, {
      eyePc: [0, 0, 3_100_000],
      axes,
      focalPx: 2e7,
      widthPx: 1600,
      heightPx: 1600,
    });
    expect(outside3Mpc.stars.length).toBeGreaterThanOrEqual(2);
    expect(outside3Mpc.stars.map(s => s.address)).toContain('10/273/448/247/0>4/0/0/0/3');
  });
});
