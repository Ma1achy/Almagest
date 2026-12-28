import { gasMaps } from '../maps';
import { mapColumn } from '../../../../../../../../../src/makers/cosmos/galaxy/physics/dust/density';
import { expect, it } from 'vitest';
import { PRESETS } from '../../../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { featherPaths } from '../../../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/feathers';
import { randF32 } from '../../../../../../../../../src/core/random/rng';
import { molecularSite } from '../../../../../../../../../src/makers/cosmos/galaxy/physics/gas/clouds';
import { columnArea } from '../../../../../../../../../src/makers/cosmos/galaxy/physics/dust-budget';
import {
  evalSpiralKinematics,
  spiralArmAngleAtR,
  buildGalaxyStructureContext as build,
} from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { emitHiiNebulaeSubsystem } from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/hii-nebulae';
import { emitGasFieldDust } from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/dust/gas';
import { SplatBufferWriter, type EmitPrimitiveArgs } from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/writer';
import { sfActivityOf } from '../../../../../../../../../src/makers/cosmos/galaxy/scene/stellar/populations';
import { p } from './samples';

export function checkAssociations() {
  function association(p: typeof PRESETS.spiral) {
    const c = build(p), gas = c.gas!;
    const writer = new SplatBufferWriter(1520);
    const knots: EmitPrimitiveArgs[] = [];
    writer.emit = s => knots.push(s);
    emitHiiNebulaeSubsystem(writer, c, 1520, 100, sfActivityOf(p));
    const lanes = emitGasFieldDust(gas, 4600, 1).splats.filter(
      s => s.phase === 'H2' && s.sx > 3 * s.sy);
    const radii = [.15, .30, .50];
    const fractions = (rotated: boolean) => {
      let total = 0;
      const sums = radii.map(() => 0);
      for (const k of knots) {
        if (k.microDetail < 2 || Math.hypot(k.x, k.y) < .35) continue;
        const light = k.lum1e6Lsun * k.dustOrNeb;
        total += light;
        const x = rotated ? -k.y : k.x, y = rotated ? k.x : k.y;
        let d2 = Infinity;
        for (const s of lanes) d2 = Math.min(d2, (s.x - x) ** 2 + (s.y - y) ** 2);
        for (const [i, r] of radii.entries()) if (d2 * gas.kpcPerUnit ** 2 < r * r) sums[i]! += light;
      }
      return sums.map(sum => sum / total);
    };
    const h2 = (r: number, phi: number) => gas.sigma('H2', r, phi);
    const dense = (rotated: boolean) => {
      let total = 0, sum = 0;
      for (const k of knots) {
        if (k.microDetail < 2 || Math.hypot(k.x, k.y) < .35) continue;
        const light = k.lum1e6Lsun * k.dustOrNeb, r = Math.hypot(k.x, k.y) * gas.kpcPerUnit;
        let mean = 0;
        for (let j = 0; j < 64; j++) mean += h2(r, j * Math.PI / 32) / 64;
        total += light;
        if (h2(r, Math.atan2(k.y, k.x) + (rotated ? Math.PI / 2 : 0)) > mean) sum += light;
      }
      return sum / total;
    };
    let born = 0, random = 0, sites = 0;
    for (let i = 0; i < 400; i++) {
      const q = molecularSite(gas, i, p.seed >>> 0);
      if (q.r / gas.kpcPerUnit < .35) continue;
      let mean = 0;
      for (let j = 0; j < 64; j++) mean += h2(q.r, j * Math.PI / 32) / 64;
      sites++; born += Number(h2(q.r, q.phi) > mean);
      random += Number(h2(q.r, 2 * Math.PI * randF32(p.seed, 77, i, 3)) > mean);
    }
    return { real: fractions(false), control: fractions(true), dense: dense(false), denseControl: dense(true), born: born / sites, random: random / sites };
  }

  it('concentrates compact H II light near molecular lanes at fixed radius', () => {
    const { real, control } = association(p);
    expect(real[1]!).toBeGreaterThan(.5);
    expect(real[1]!).toBeGreaterThan(2 * control[1]!);
  });

  it.each(['spiral', 'barred'] as const)('checks %s association across seeds and distances', name => {
    const samples = [628, 1300, 1365, 3627, 4535, 1566, 715, 42].map(seed => association({ ...PRESETS[name], seed }));
    for (const [i, pc] of [150, 300, 500].entries()) {
      const median = (key: 'real' | 'control') => {
        const sorted = samples.map(s => s[key][i]!).sort((a, b) => a - b);
        return (sorted[3]! + sorted[4]!) / 2;
      };
      console.log(name, pc, median('real'), median('control'));
      expect(median('real')).toBeGreaterThan(2 * median('control'));
      if (pc === 300) {
        if (name === 'spiral') expect(median('real')).toBeGreaterThan(.75);
      }
    }
    console.log(name, 'on dense H2', samples.map(s => s.dense), 'quarter turn', samples.map(s => s.denseControl));
    const least = name === 'spiral' ? .6 : .45;
    for (const s of samples) { expect(s.dense).toBeGreaterThan(.45); expect(s.born).toBeGreaterThan(least); expect(s.random).toBeLessThan(.42); }
    expect(samples.map(s => s.dense).sort((a, b) => a - b)[3]!).toBeGreaterThan(.7);
    const mean = (key: 'dense' | 'denseControl') => samples.reduce((q, s) => q + s[key], 0) / samples.length;
    expect(mean('dense')).toBeGreaterThan(2 * mean('denseControl'));
  }, 30000);

  const barredMedian = (generator: 'accepted' | 'measured') => () => {
    const real = [628, 1300, 1365, 3627, 4535, 1566, 715, 42]
      .map(seed => association({ ...PRESETS.barred, seed, generator }).real[1]!).sort((a, b) => a - b);
    expect((real[3]! + real[4]!) / 2).toBeGreaterThan(.65);
  };
  it('keeps the barred association median above .65 at 300 pc', barredMedian('accepted'), 30000);
  it.fails('keeps the barred association median above .65 at 300 pc (measured laws)', barredMedian('measured'), 30000);

  it.each(['spiral', 'barred'] as const)('measures %s surface contrast outside the bar', name => {
    const c = build(PRESETS[name]), gas = c.gas!, scale = gas.kpcPerUnit;
    const lo = Math.max(2, 1.1 * c.params.barLen * c.wBar * scale), hi = c.rCorotation * scale;
    const sin = Math.sin(Math.atan(c.tanPitch));
    const arm = (r: number, phi: number) => {
      const phase = evalSpiralKinematics(c, r / scale).dustPhaseRad;
      return Number(c.arms.some((_, k) => {
        const d = phi - spiralArmAngleAtR(c, k, r / scale, phase);
        return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * r * sin < .5;
      }));
    };
    const mass = [0, 0], area = [0, 0], mol = [0, 0], column = [0, 0];
    const maps = gasMaps(gas);
    for (let i = 0; i < 64; i++) {
      const r = lo + (hi - lo) * (i + .5) / 64;
      for (let j = 0; j < 128; j++) {
        const phi = j * Math.PI / 64, k = arm(r, phi);
        area[k]! += r;
        mol[k]! += r * gas.sigma('H2', r, phi);
        column[k]! += r * mapColumn(maps, r / scale * Math.cos(phi), r / scale * Math.sin(phi));
      }
    }
    const resolved = [0, 0], molecular = [0, 0];
    const peaks: number[][] = [[], []];
    const gmc = [0, 0];
    const catalogue = emitGasFieldDust(gas, 4600, 1);
    for (const [i, s] of catalogue.splats.entries()) {
      const r = Math.hypot(s.x, s.y) * scale;
      if (r < lo || r >= hi) continue;
      const k = arm(r, Math.atan2(s.y, s.x));
      const dust = s.tau * columnArea(s.sx, s.sy, s.sz);
      mass[k]! += dust;
      peaks[k]!.push(s.tau);
      if (s.phase === 'cloud') {
        gmc[k]! += catalogue.diagnostics.clouds[i]!.mass;
        resolved[k]! += dust;
      }
      if (s.phase === 'cloud' || s.phase === 'H2') molecular[k]! += dust;
    }
    const share = gmc[0]! / (gmc[0]! + gmc[1]!);
    const median = peaks.map(a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]!);
    console.log(name, 'interarm share of GMC mass', share, 'median packet tau', median,
      'resolved fractions of molecular and total dust', resolved[0]! / molecular[0]!, resolved[0]! / mass[0]!);
    expect(median[0]!).toBeLessThan(.5 * median[1]!);
    expect(share).toBeGreaterThan(.10);
    expect(share).toBeLessThan(.40);
    expect(resolved[0]! / molecular[0]!).toBeLessThan(.5);
    for (const values of [mol, column]) {
      const contrast = values[1]! / values[0]! * area[0]! / area[1]!;
      console.log(name, values === mol ? 'H2' : 'dust', contrast);
      // source: Nieten+2006 astro-ph/0512563, western arms of M31 reach a CO contrast of 20.
      expect(contrast).toBeGreaterThan(2);
      expect(contrast).toBeLessThan(values === mol ? 8 : 5);
    }
  });

  it.each(['spiral', 'barred'] as const)('resolves curved, spaced %s feathers', name => {
    const ctx = build(PRESETS[name]), gas = ctx.gas!, scale = gas.kpcPerUnit;
    const paths = [...featherPaths(ctx, gas.model).values()].filter(p => p.points.length > 5);
    const { splats } = emitGasFieldDust(gas, ctx.params.nDustEmit, 1);
    const molecular = splats.filter(s => s.phase === 'cloud' || s.phase === 'H2');
    expect(molecular.filter(s => s.sx < 2 * s.sy).length).toBeGreaterThan(.2 * molecular.length);
    const arm = Math.atan(ctx.tanPitch), corotation = ctx.rCorotation * scale;
    const quantiles = (x: number[]) => [.16, .5, .84].map(q => +x.sort((a, b) => a - b)[Math.floor(q * x.length)]!.toFixed(2));
    for (let k = 0; k < ctx.armsEff; k++) {
      const roots: number[] = [], angles: number[] = [], turns: number[] = [], lengths: number[] = [];
      for (const { arm: host, points } of paths) {
        if (host !== k) continue;
        if (points[0]!.r > corotation) points.reverse();
        const inner = points[0]!, outer = points[points.length - 1]!;
        const middle = points[points.length >> 1]!;
        const pitch = (p: typeof inner) => Math.atan2(1, ctx.winding * p.r * p.slope) * 180 / Math.PI;
        roots.push(inner.r / Math.sin(arm));
        angles.push(pitch(inner) - arm * 180 / Math.PI);
        turns.push(pitch(inner) - pitch(middle));
        lengths.push(Math.hypot(outer.r - inner.r, inner.r * (outer.phi - inner.phi)));
      }
      roots.sort((a, b) => a - b);
      const spacing = quantiles(roots.slice(1).map((r, i) => r - roots[i]!))[1]!;
      console.log(name, k, { feathers: roots.length, spacing, relativePitch: quantiles(angles), turn: quantiles(turns), lengths: quantiles(lengths) });
      expect(roots.length).toBeGreaterThan(4);
      expect(spacing).toBeGreaterThan(.3);
      expect(spacing).toBeLessThan(2);
      expect(quantiles(angles)[1]).toBeGreaterThan(40);
      expect(quantiles(angles)[1]).toBeLessThan(100);
      expect(quantiles(turns)[1]).toBeGreaterThan(0);
      expect(quantiles(lengths)[1]).toBeGreaterThan(.5);
    }
  });
}
