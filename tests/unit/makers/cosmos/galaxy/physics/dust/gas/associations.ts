import { gasMaps } from './grid/maps';
import { mapColumn } from '../../../../../../../../src/makers/cosmos/galaxy/physics/dust/density';
import { expect, it } from 'vitest';
import { PRESETS } from '../../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { featherPaths } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/feathers';
import { randF32 } from '../../../../../../../../src/core/random/rng';
import { birthplace, sceneDust } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/birthplace';
import { emitStarClustersSubsystem, type ObRootDonor } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/star-clusters';
import { molecularBirthSite } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/structure/births';
import { molecularSite } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/clouds';
import { columnArea } from '../../../../../../../../src/makers/cosmos/galaxy/physics/dust-budget';
import {
  evalSpiralKinematics,
  spiralArmAngleAtR,
  buildGalaxyStructureContext as build,
} from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { emitHiiNebulaeSubsystem } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/hii-nebulae';
import { emitGasFieldDust } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/dust/gas';
import { sfActivityOf } from '../../../../../../../../src/makers/cosmos/galaxy/scene/stellar/populations';
import { p } from './samples';
import { laneDistanceKpc2, molecularLanes } from './molecular-lanes';

export function checkAssociations() {
  it('measures the 300 pc neighbourhood of a lane between sampled rings', () => {
    const H2 = new Float64Array([4, 1, 1, 1]);
    const lanes = molecularLanes([{ r: 1, H2 }, { r: 2, H2 }]);
    expect(lanes).toHaveLength(1);
    const cos = Math.SQRT1_2;
    const distance = (offsetKpc: number) => laneDistanceKpc2((1.5 - offsetKpc) * cos, (1.5 + offsetKpc) * cos, lanes);
    expect(distance(0)).toBeCloseTo(0, 12);
    expect(distance(.299)).toBeLessThan(.3 ** 2);
    expect(distance(.301)).toBeGreaterThan(.3 ** 2);
  });

  it.each(['accepted', 'measured'] as const)('draws %s birth sites in proportion to the live molecular column', generator => {
    const params = { ...PRESETS.barred, generator, seed: 1365 };
    const gas = build(params).gas!;
    const sectors = 12, rings = 3, draws = 16384, turn = 2 * Math.PI;
    const ringWidthKpc = 2 * gas.tables.profiles.lH2;
    const cell = (rKpc: number, phi: number) =>
      Math.min(rings - 1, Math.floor(rKpc / ringWidthKpc)) * sectors + Math.floor(((phi / turn % 1 + 1) % 1) * sectors);
    const column = new Float64Array(sectors * rings), births = new Float64Array(column.length);
    for (let i = 0; i < 600; i++) for (let j = 0; j < 384; j++) {
      const rKpc = (i + .5) * 12 * ringWidthKpc / 600, phi = (j + .5) * turn / 384;
      column[cell(rKpc, phi)]! += rKpc * gas.sigma('H2', rKpc, phi);
    }
    for (let i = 0; i < draws; i++) {
      const { r, phi } = molecularBirthSite(gas, i, params.seed);
      births[cell(r, phi)]!++;
    }
    const total = column.reduce((sum, value) => sum + value, 0);
    const variation = births.reduce((sum, count, i) => sum + Math.abs(count / draws - column[i]! / total), 0) / 2;
    // source: 36 multinomial bins and 16384 draws give a sampling variation of at most sqrt(35/16384)/2 in expectation.
    expect(variation).toBeLessThan(.04);
  });

  it('carries the same molecular births into young-star and H II anchors', () => {
    const params = { ...PRESETS.barred, generator: 'measured' as const, seed: 1365 };
    const ctx = build(params), gas = ctx.gas!, dust = sceneDust(ctx);
    const records: ObRootDonor[] = [];
    const activity = sfActivityOf(params);
    emitStarClustersSubsystem(undefined, ctx, {
      nAgnMax: 0, agnLum1e6LsunR: 0, agnStrength: 0,
      nGcMax: 0, gcLum1e6LsunR: 0, gcStrength: 0,
      nObMax: 96, obLum1e6LsunR: 1, sfActivity: activity, exactBudgetMode: true,
    }, { sceneRevision: 'molecular birth', records });
    emitHiiNebulaeSubsystem(ctx, 96, 100, activity, true, records);
    const anchors = ctx.anchors.filter(anchor => anchor.kind === 2);
    expect(anchors.length).toBeGreaterThan(0);
    let drifting = 0;
    for (const donor of records) {
      if (!anchors.some(anchor => anchor.x === donor.positionHr[0] && anchor.y === donor.positionHr[1])) continue;
      const { candidateIndex, generation = 0 } = donor.id;
      const { r, phi } = molecularBirthSite(gas, candidateIndex, params.seed);
      const born = birthplace(gas, dust, candidateIndex, generation, r, phi);
      for (const [axis, position] of donor.positionHr.entries()) {
        expect(position - donor.movedHr[axis]!).toBeCloseTo(born[axis]!, 6);
      }
      if (Math.hypot(...donor.movedHr) > 0) drifting++;
    }
    expect(drifting).toBeGreaterThan(0);
  });

  function association(p: typeof PRESETS.spiral) {
    const c = build(p), gas = c.gas!;
    emitHiiNebulaeSubsystem(c, 1520, 100, sfActivityOf(p));
    const knots = c.anchors.filter(region => region.kind === 2);
    const lanes = molecularLanes(gas.tables.rings);
    const radii = [.15, .30, .50];
    const fractions = (rotated: boolean) => {
      let total = 0;
      const sums = radii.map(() => 0);
      for (const k of knots) {
        if (Math.hypot(k.x, k.y) < .35) continue;
        const light = k.lum1e6Lsun;
        total += light;
        const x = rotated ? -k.y : k.x, y = rotated ? k.x : k.y;
        const distanceKpc2 = laneDistanceKpc2(x * gas.kpcPerUnit, y * gas.kpcPerUnit, lanes);
        for (const [i, r] of radii.entries()) if (distanceKpc2 < r * r) sums[i]! += light;
      }
      return sums.map(sum => sum / total);
    };
    const h2 = (r: number, phi: number) => gas.sigma('H2', r, phi);
    const dense = (rotated: boolean) => {
      let total = 0, sum = 0;
      for (const k of knots) {
        if (Math.hypot(k.x, k.y) < .35) continue;
        const light = k.lum1e6Lsun, r = Math.hypot(k.x, k.y) * gas.kpcPerUnit;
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
    }
    console.log(name, 'on dense H2', samples.map(s => s.dense), 'quarter turn', samples.map(s => s.denseControl));
    const least = name === 'spiral' ? .6 : .45;
    for (const s of samples) { expect(s.dense).toBeGreaterThan(.45); expect(s.born).toBeGreaterThan(least); expect(s.random).toBeLessThan(.42); }
    expect(samples.map(s => s.dense).sort((a, b) => a - b)[3]!).toBeGreaterThan(.7);
    const mean = (key: 'dense' | 'denseControl') => samples.reduce((q, s) => q + s[key], 0) / samples.length;
    expect(mean('dense')).toBeGreaterThan(2 * mean('denseControl'));
  });

  const barredMedian = (generator: 'accepted' | 'measured') => () => {
    const excess = [628, 1300, 1365, 3627, 4535, 1566, 715, 42].map(seed => {
      const { real, control } = association({ ...PRESETS.barred, seed, generator });
      return real[1]! - 2 * control[1]!;
    }).sort((a, b) => a - b);
    expect((excess[3]! + excess[4]!) / 2).toBeGreaterThan(0);
  };
  it('favours live barred molecular lanes over the rotated control at 300 pc', barredMedian('accepted'));
  it('favours live barred molecular lanes over the rotated control at 300 pc (measured laws)', barredMedian('measured'));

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
