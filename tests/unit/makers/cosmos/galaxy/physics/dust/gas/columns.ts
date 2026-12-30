import { generateProceduralSplats } from '../../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { PC_PER_KPC } from '../../../../../../../../src/core/physics/frames/coordinates';
import { KAPPA_D } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/light/metallicity';
import { verticalAt } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/vertical';
import { expect, it } from 'vitest';
import { PRESETS } from '../../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { columnArea } from '../../../../../../../../src/makers/cosmos/galaxy/physics/dust-budget';
import { buildGalaxyStructureContext as build } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { emitHiiNebulaeSubsystem } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/hii-nebulae';
import { emitGasFieldDust } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/dust/gas';
import { recombination } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/light/ionisation';
import { attenuationKLambda } from '../../../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { lineRestUm } from '../../../../../../../../src/core/physics/light/gas/recombination';
import { p, draw, change } from './samples';

export function checkColumns() {
  it('keeps elongated, inclined extraplanar packets within the lifted dust budget', () => {
    const gas = build(PRESETS.edge_on).gas!;
    const { splats, diagnostics } = emitGasFieldDust(gas, 2048, 1);
    const lifted = splats.filter(s => s.phase === 'ep');
    expect(lifted.length).toBeGreaterThan(0);
    let area = 0;
    for (const s of lifted) {
      area += 2 * Math.PI * s.tau * columnArea(s.sx, s.sy, s.sz);
      expect(s.sx / Math.max(s.sy, s.sz)).toBeGreaterThan(2);
      const [x, y, z, w] = s.orientation;
      expect(Math.abs(2 * (x! * z! - w! * y!))).toBeGreaterThan(.5);
    }
    expect(area / diagnostics.budget).toBeCloseTo(gas.tables.ep, 7);
  });

  it.each(['quenched_s0', 'elliptical'] as const)('settles dust in an isolated %s gas layer', name => {
    const params = { ...PRESETS[name], gasFraction: .06, dust: .7 };
    const scene = generateProceduralSplats(params);
    const gas = scene.structureCtx.gas!;
    const { tables } = gas;
    const dustMassMsun = scene.dustColumnBudget * (PC_PER_KPC * gas.kpcPerUnit) ** 2 / KAPPA_D;
    expect(dustMassMsun).toBeGreaterThan(0);
    expect(dustMassMsun / tables.dustMass).toBeCloseTo(1, 6);
    expect(scene.absorbedBol1e6Lsun).toBeGreaterThan(0);
    expect(scene.emittedIr1e6Lsun / scene.absorbedBol1e6Lsun).toBeCloseTo(1, 6);
    let radial = 0, vertical = 0;
    for (const ring of tables.rings) {
      const { HI, H2 } = verticalAt(tables.vertical, ring.r);
      const atomicDustMsun = ring.dg * ring.mHI * ring.coldMean;
      const molecularDustMsun = ring.dg * ring.mH2;
      radial += (atomicDustMsun + molecularDustMsun) * ring.r ** 2;
      vertical += atomicDustMsun * (HI.rms / PC_PER_KPC) ** 2 + molecularDustMsun * (H2.rms / PC_PER_KPC) ** 2;
    }
    expect(vertical).toBeLessThan(.1 * radial);
    expect(generateProceduralSplats({ ...params, gasFraction: 0 }).dustColumnBudget).toBe(0);
  });

  it('keeps the same parents, photon budget and clearing across a fourfold packet change', () => {
    const measure = (n: number) => {
      const ctx = build(p);
      emitHiiNebulaeSubsystem(ctx, n, 100, p.knots);
      return { bubbles: ctx.superbubbles, ledger: ctx.gas!.ionised };
    };
    const a = measure(380), b = measure(1520);
    expect(a.bubbles.length).toBeGreaterThan(0);
    expect(a.bubbles).toEqual(b.bubbles);
    expect(a.ledger.photons / b.ledger.photons).toBeCloseTo(1, 12);
    expect(a.ledger.diffuse / b.ledger.diffuse).toBeCloseTo(1, 12);
    // Case B (Storey & Hummer 1995) over the records' densities: 2.86 within 1 %.
    expect(Math.abs(a.ledger.ha / a.ledger.hb / 2.86 - 1)).toBeLessThan(.01);
    const screen = recombination(1e49, 100, 1), bare = recombination(1e49, 100, 0);
    const dk = attenuationKLambda(lineRestUm('Hb')) - attenuationKLambda(lineRestUm('Ha'));
    expect(screen.ha / screen.hb / (bare.ha / bare.hb)).toBeCloseTo(Math.exp(dk), 10);
  });

  it('has no radial lookup jumps in molecular or metal columns', () => {
    const g = build(p).gas!;
    let worst = 0;
    for (const { lo } of g.tables.rings.slice(1)) for (let j = 0; j < 128; j++) {
      const phi = j * .05;
      for (const sample of [(r: number) => g.sigma('H2', r, phi), (r: number) => g.tauFaceOn(r, phi)]) {
        const a = sample(lo - 1e-8), b = sample(lo + 1e-8);
        worst = Math.max(worst, Math.abs(a - b) / Math.max(a, b));
      }
    }
    expect(worst).toBeLessThan(1e-5);
  });

  it('keeps cloud virial scatter at fixed seed', () => {
    const { clouds } = emitGasFieldDust(build(p).gas!, 1600, 1).diagnostics;
    const alpha = clouds.map(c => 5 * c.sigmaV ** 2 * c.radius / (.00430091 * c.mass)).sort((a,b) => a-b);
    expect(alpha[320]).toBeGreaterThan(1);
    expect(alpha[320]).toBeLessThan(1.6);
    expect(alpha[540]! / alpha[100]!).toBeGreaterThan(3);
  });

  it.each([
    ['pitchDeg', 17.4, .01], ['arms', 2.4999, .0004], ['bar', .12, .0002],
    ['bar', 0, .001], ['barLen', .55, .0002], ['barAngleDeg', 22, .01],
    ['armStrength', .8605, .0002], ['armWidth', .2805, .0002], ['flocc', .24, .0002],
    ['intrinsicLum1e6LsunR', 24000, 29], ['knots', .84, .0002], ['dust', .72, .0003],
    ['bulge', .2, .0002], ['ring', 0, .0002], ['ringR', 1, .001],
    ['warpStrength', .15, .0002], ['warpAngleDeg', 25, .01], ['quenchRadius', .21, .001],
    ['arms', 1.9999, .0002], ['gasFraction', .23, .0001], ['stellarTimeMyr', 3, .0001],
    ['outerRing', .2, .0002], ['nuclearRing', .2, .0002],
    ['bulgeSize', .28, .0002], ['bulgeFlat', .78, .0002], ['sersicN', 2, .0002],
    ['halo', .05, .0002], ['bpPseudobulge', .2, .0002], ['discBreak', .2, .0002],
    ['lopsidedM1', .11, .0002], ['isophoteTwistDeg', 5, .01], ['boxyA4', .02, .0001],
    ['coreBreak', .05, .0001], ['clumpVdi', .1, .0002], ['companions', .2, .0002],
    ['ramAngleDeg', 135, .01], ['polarTiltDeg', 84, .01], ['pitchOffsetDeg', 1, .01],
    ['mTime', 1, .01], ['vary', .42, .0001], ['thick', .1, .0001],
  ] as const)('converges during %s edits around %f', (key, start, step) => {
    const at = (d: number) => draw({ ...p, [key]: start + d });
    const base = at(0);
    const [full, half, quarter] = [1, .5, .25].map(f => change(base, at(step * f)));
    expect(full).toBeLessThan(.02);
    expect(half).toBeLessThan(.8 * full! + 1e-7);
    expect(quarter).toBeLessThan(.8 * half! + 1e-7);
  });
}
