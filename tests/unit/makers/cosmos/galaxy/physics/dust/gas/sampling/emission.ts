import { generateProceduralSplats } from '../../../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { expect, it } from 'vitest';
import { PRESETS } from '../../../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { shockSite } from '../../../../../../../../../src/makers/cosmos/galaxy/physics/gas/structure/shocks';
import { featherPaths } from '../../../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/feathers';
import { molecularSite } from '../../../../../../../../../src/makers/cosmos/galaxy/physics/gas/clouds';
import {
  evalSpiralKinematics,
  spiralArmAngleAtR,
  buildGalaxyStructureContext as build,
} from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { emitHiiNebulaeSubsystem } from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/hii-nebulae';
import { emitGasFieldDust } from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/dust/gas';
import { SplatBufferWriter, type EmitPrimitiveArgs } from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/writer';
import { nebularFraction, recombination, stromgrenPc } from '../../../../../../../../../src/makers/cosmos/galaxy/physics/gas/light/ionisation';
import { sfActivityOf } from '../../../../../../../../../src/makers/cosmos/galaxy/scene/stellar/populations';
import { haPerMillionLsunR } from '../../../../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { catalogueMetrics } from '../../../../../../../../../tools/measure/dust/dust-metrics';
import { p } from './samples';

export function checkEmission() {
  it('keeps a declining optical dust profile and closes the energy budget', () => {
    const scene = generateProceduralSplats(p);
    const { scaleOverRd: scale, tauByQuarterRd: tau } = catalogueMetrics(scene).face;
    expect(scale).toBeLessThan(4);
    expect(tau[14]!).toBeLessThan(.5 * tau[4]!);
    expect(scene.emittedIr1e6Lsun / scene.absorbedBol1e6Lsun).toBeCloseTo(1, 6);
  });

  it('keeps the dust scale length beyond the stellar one', () => {
    expect(catalogueMetrics(generateProceduralSplats({ ...p, generator: 'measured' })).face.scaleOverRd).toBeGreaterThan(1);
  });

  it('uses case B at 10,000 K and requires an actual reservoir', () => {
    expect(stromgrenPc(1e49, 100)).toBeCloseTo(3.154, 2);
    const ctx = build(p), writer = new SplatBufferWriter(380);
    expect(ctx.gas).toBeTruthy();
    emitHiiNebulaeSubsystem(writer, { ...ctx, gas: null }, 380, 100);
    expect(writer.count).toBe(0);
    emitHiiNebulaeSubsystem(writer, ctx, 380, 100);
    expect(writer.count).toBeGreaterThan(0);
  });

  it('matches the Case B line luminosity up to the interpolated template capacity', () => {
    for (const age of [6, 6.21, 6.47]) {
      const capacity = haPerMillionLsunR(age, -.1);
      expect(capacity).toBeGreaterThan(1e38);
      const q = 1e49;
      const fraction = nebularFraction(q, 1, age, -.1);
      expect(fraction * capacity / recombination(q, 10).ha).toBeCloseTo(1, 10);
      expect(nebularFraction(1e55, 1, age, -.1)).toBe(1);
      expect(nebularFraction(q, 0, age, -.1)).toBe(0);
    }
  });

  it('conserves continuum and nebular light when resolving compact siblings', () => {
    const budgets = [380, 1520].map(count => {
      const writer = new SplatBufferWriter(count);
      const knots: EmitPrimitiveArgs[] = [];
      writer.emit = s => knots.push(s);
      emitHiiNebulaeSubsystem(writer, build(p), count, 100, sfActivityOf(p));
      expect(knots.reduce((sum, s) => sum + s.lum1e6Lsun, 0)).toBeCloseTo(100, 7);
      return knots.reduce((sum, s) => sum + s.lum1e6Lsun * s.dustOrNeb, 0);
    });
    expect(budgets[0]).toBeGreaterThan(0);
    expect(budgets[0]).toBeCloseTo(budgets[1]!, 7);
  });

  it('keeps compact fronts and gives older siblings less line emission', () => {
    const ctx = build(p);
    const writer = new SplatBufferWriter(1520);
    const knots: EmitPrimitiveArgs[] = [];
    writer.emit = s => knots.push(s);
    emitHiiNebulaeSubsystem(writer, ctx, 1520, 100, sfActivityOf(p));
    const compact = knots.filter(k => k.microDetail >= 2);
    const diffuse = knots.filter(k => k.microDetail < 2 && k.lum1e6Lsun > 0);
    expect(diffuse.length).toBeGreaterThan(0);
    for (const k of diffuse) {
      expect(k.dustOrNeb).toBeCloseTo(1, 10);
      expect(k.sx).toBeGreaterThan(3 * k.sz);
    }
    const aspect = compact.map(k => k.sx / k.sy);
    expect(Math.max(...aspect) / Math.min(...aspect)).toBeGreaterThan(3);
    const byId = new Map(compact.map(k => [k.seedId, k]));
    const pairs = compact.filter(k => (k.seedId - 50000) % 4 === 0 && byId.has(k.seedId + 2));
    expect(pairs.length).toBeGreaterThan(10);
    for (const core of pairs) {
      const cleared = byId.get(core.seedId + 2)!;
      expect(cleared.u0).toBeGreaterThan(core.u0);
      expect(cleared.dustOrNeb).toBeLessThanOrEqual(core.dustOrNeb);
      const sigmaPc = Math.sqrt(cleared.sx * cleared.sy) * ctx.gas!.kpcPerUnit * 1000;
      expect(sigmaPc).toBeGreaterThan(7);
    }
  });

  it('disperses older associations across the local arm normal at both radii', () => {
    const scene = generateProceduralSplats(p, { obRootDonorSceneRevision: 'test' });
    const ctx = scene.structureCtx, gas = ctx.gas!;
    for (const outer of [false, true]) {
      const young: number[] = [], old: number[] = [];
      for (const d of scene.obRootDonors!) {
        const site = molecularSite(gas, d.id.candidateIndex, p.seed);
        if ((site.r > 3.85) !== outer) continue;
        const [x, y] = d.positionHr;
        const normal = site.phi - ctx.winding * Math.atan(ctx.tanPitch) + site.bend;
        const dx = x * gas.kpcPerUnit - site.r * Math.cos(site.phi);
        const dy = y * gas.kpcPerUnit - site.r * Math.sin(site.phi);
        const offset = 1000 * (dx * Math.cos(normal) + dy * Math.sin(normal));
        const age = 10 ** (d.logAgeYr - 6);
        if (age < 6) young.push(offset);
        if (age > 12 && age < 30) old.push(offset);
      }
      const span = (values: number[]) => {
        expect(values.length).toBeGreaterThan(10);
        values.sort((a, b) => a - b);
        const q = (f: number) => values[Math.floor(f * values.length)]!;
        console.log(outer ? 'outer' : 'inner', values.length, q(.16), q(.5), q(.84));
        return q(.84) - q(.16);
      };
      expect(span(old)).toBeGreaterThan(span(young));
    }
  });

  it('joins cavities to the observed OB rank even after drift and replacement', () => {
    for (const stellarTimeMyr of [0, 21, 73]) {
      const a = generateProceduralSplats({ ...p, stellarTimeMyr }, { obRootDonorSceneRevision: 'test' });
      const donors = new Map(a.obRootDonors!.map(d => [d.id.candidateIndex, d]));
      expect(a.structureCtx.superbubbles.length).toBeGreaterThan(0);
      for (const b of a.structureCtx.superbubbles) {
        const d = donors.get(b.parentRank!)!;
        expect(d.logAgeYr).toBeLessThan(6 + Math.log10(12));
        expect(d.positionHr.slice(0, 3)).toEqual([b.x, b.y, b.z]);
      }
    }
  });

  it('retains the contributing winds in donor order across shell bins', () => {
    const ctx = generateProceduralSplats(p).structureCtx;
    const gas = ctx.gas!;
    const { nearby, splats } = emitGasFieldDust(gas, 512, 1);
    let hits = 0;
    for (const { x, y } of splats) {
      const inside = (b: typeof ctx.superbubbles[number]) =>
        Math.hypot(x - b.x, y - b.y) <= b.radius + 2 * (.035 / gas.kpcPerUnit + .48 * b.radius);
      const full = ctx.superbubbles.filter(inside);
      hits += full.length;
      expect(nearby(x, y).filter(inside)).toEqual(full);
    }
    expect(hits).toBeGreaterThan(0);
  });

  it('produces a finite empty-gas endpoint without legacy extinction', () => {
    const a = generateProceduralSplats({ ...p, gasFraction: 0 });
    expect(a.structureCtx.gas).toBeNull();
    expect(a.structureCtx.units.kpcPerUnit).toBeGreaterThan(0);
    expect(a.emittedIr1e6Lsun).toBe(0);
  });

  it.each([1, -1] as const)('follows both leading bar edges for winding %i', winding => {
    const c = build({ ...PRESETS.barred, winding });
    const gas = c.gas!, flow = gas.tables.bar!, sense = winding < 0 ? 1 : -1;
    const deep = flow.ridge.filter(q => q.depth > 4 && q.r > .2 * flow.length);
    expect(deep.length).toBeGreaterThan(10);
    for (const side of [0, Math.PI]) for (const q of deep) {
      const x = q.r * Math.cos(sense * q.theta + side), y = q.r * Math.sin(sense * q.theta + side);
      expect(winding * x * y).toBeLessThan(0);
      const target = c.barAngleRad + sense * q.theta + side;
      for (const d of [-.12, .12]) {
        const site = shockSite(gas, q.r, target + d, false);
        const miss = Math.atan2(Math.sin(site.phi - target), Math.cos(site.phi - target));
        expect(Math.abs(miss)).toBeLessThan(.06);
        expect(site.ridge).toBeGreaterThan(.45);
      }
    }
    const depths = flow.ridge.map(q => q.depth), widths = flow.ridge.map(q => q.width);
    expect(Math.max(...depths) / Math.min(...depths)).toBeGreaterThan(2);
    expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(2);
    expect(flow.ridge[0]!.theta - flow.ridge[flow.ridge.length - 1]!.theta).toBeGreaterThan(Math.PI / 3);
  });

  it.each([1, -1] as const)('confines strong feather capture to the trailing side for winding %i', winding => {
    const c = build({ ...p, bar: 0, winding }), gas = c.gas!;
    let captured = 0, upstream = 0;
    for (const { arm, points } of featherPaths(c, gas.model).values()) for (const { r, phi } of points) {
      const radius = r / gas.kpcPerUnit;
      const host = spiralArmAngleAtR(c, arm, radius, evalSpiralKinematics(c, radius).dustPhaseRad);
      const flow = -winding * Math.sign(gas.model.sample('omega', r) - gas.model.sample('omega', c.rCorotation * gas.kpcPerUnit));
      const lag = flow * Math.atan2(Math.sin(phi - host), Math.cos(phi - host));
      if (lag * r < -.15) upstream++;
      const site = shockSite(gas, r, phi, true, 0, 0), other = shockSite(gas, r, phi, true, 0, 1);
      if (Math.max(site.ridge, other.ridge) > .9) captured++;
    }
    expect(captured).toBeGreaterThan(50);
    expect(upstream).toBe(0);
  });
}
