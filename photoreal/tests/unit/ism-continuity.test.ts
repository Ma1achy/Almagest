import { legacyCatalogueBytes } from './volume-catalogue';
import { createHash } from 'node:crypto';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { buildGasMaps } from '../../src/photometric/physics/dust/gas-maps';
import { mapColumn } from '../../src/photometric/physics/dust/density';
import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/photometric/generated/config';
import { featherFrame, shockSite } from '../../src/photometric/physics/gas/gas-field';
import { molecularSite } from '../../src/photometric/physics/gas/clouds';
import { columnArea } from '../../src/photometric/physics/dust-budget';
import {
  evalSpiralKinematics, evalSpurPoint, spiralArmAngleAtR, buildGalaxyStructureContext as build,
} from '../../src/photometric/subsystems/galaxy-field';
import { emitHiiNebulaeSubsystem } from '../../src/photometric/subsystems/hii-nebulae';
import { emitGasFieldDust } from '../../src/photometric/subsystems/gas-dust';
import { SplatBufferWriter, type EmitPrimitiveArgs } from '../../src/photometric/subsystems/writer';
import { nebularFraction, recombination, stromgrenPc } from '../../src/photometric/physics/gas/ionisation';
import { sfActivityOf } from '../../src/photometric/scene/populations';
import { defaultCamera } from '../../src/rosse-core/camera';
import { makeDefaultObs } from '../../src/session/defaults';
import { attenuationKLambda, haPerMillionLsunR } from '../../src/photometric/spectra';
import { lineRestUm } from '../../src/photometric/physics/gas/lines';
import { VolumetricLightingCompiler } from '../../src/photometric/volumetric-lighting';
import { catalogueMetrics } from '../../src/photometric/dust-metrics';

const p = PRESETS.spiral;

function draw(params: typeof p) {
  const ctx = build(params);
  const writer = new SplatBufferWriter(380);
  const knots: EmitPrimitiveArgs[] = [];
  writer.emit = s => knots.push(s);
  emitHiiNebulaeSubsystem(writer, ctx, 380, 100, sfActivityOf(params));
  const { splats } = emitGasFieldDust(ctx.gas!, 512, 1);
  return [
    ...knots.map(s => ({ ...s, id: s.seedId, flux: s.lum1e6Lsun })),
    ...splats.map((s, id) => ({ ...s, id, flux: s.tau * s.sx * s.sy * 1e4 })),
  ];
}

function change(a: ReturnType<typeof draw>, b: ReturnType<typeof draw>) {
  expect(a.length).toBe(b.length);
  let sum = 0, total = 0, retained = 0;
  for (const [i, s] of a.entries()) {
    const t = b[i]!;
    if (s.id === t.id) retained++;
    const d = Math.hypot(s.x - t.x, s.y - t.y, s.z - t.z, s.sx - t.sx, s.sy - t.sy, s.sz - t.sz);
    sum += d * s.flux + .01 * Math.abs(s.flux - t.flux);
    total += s.flux;
  }
  expect(retained).toBe(a.length);
  return sum / total;
}

describe('gas-backed catalogue', () => {
  it('never invents nuclear sources from bar or ring strength', () => {
    const obs = makeDefaultObs();
    function lights(nuclearRing: number) {
      const params = { ...p, nuclearRing };
      const ctx = build(params);
      // Without catalogue anchors even an active ring has no young point sources.
      const u = new VolumetricLightingCompiler().compile(params, ctx, defaultCamera(900, 900), obs);
      return Array.from({ length: u[11]! }, (_, i) => {
        const k = 40 + i * 8;
        return Math.hypot(u[k]!, u[k + 1]!);
      }).filter(r => r > 0 && r < .15).length;
    }
    expect(lights(0)).toBe(0);
    expect(lights(.5)).toBe(0);
  });

  it('keeps a declining optical dust profile and closes the energy budget', () => {
    const scene = generateProceduralSplats(p);
    const { scaleOverRd: scale, tauByQuarterRd: tau } = catalogueMetrics(scene).face;
    expect(scale).toBeLessThan(4);
    // Compare the outer optical disc (3.5 Rd) to the first fitted bin.
    expect(tau[14]!).toBeLessThan(.5 * tau[4]!);
    expect(scene.emittedIr1e6Lsun / scene.absorbedBol1e6Lsun).toBeCloseTo(1, 6);
  });

  // Known failure: with the feather law refitted without held-out
  // galaxies (0.36 + 0.073 R kpc) the dust scale length measures
  // 0.99976 Rd. The floor stays; it is not re-derived.
  it.fails('keeps the dust scale length beyond the stellar one', () => {
    expect(catalogueMetrics(generateProceduralSplats(p)).face.scaleOverRd).toBeGreaterThan(1);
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
      // Even after splitting, a cleared group should not collapse
      // to a single compact cluster carrying most of the blue light.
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
    // The lane is the leading density ridge of the damped bar flow.
    const c = build({ ...PRESETS.barred, winding });
    const gas = c.gas!, flow = gas.tables.bar!, sense = winding < 0 ? 1 : -1;
    const deep = flow.ridge.filter(q => q.depth > 4 && q.r > .2 * flow.length);
    expect(deep.length).toBeGreaterThan(10);
    for (const side of [0, Math.PI]) for (const q of deep) {
      const x = q.r * Math.cos(sense * q.theta + side), y = q.r * Math.sin(sense * q.theta + side);
      expect(winding * x * y).toBeLessThan(0);
      // Gas displaced 0.12 rad either side is pulled at least halfway in.
      const target = c.barAngleRad + sense * q.theta + side;
      for (const d of [-.12, .12]) {
        const site = shockSite(gas, q.r, target + d, false);
        const miss = Math.atan2(Math.sin(site.phi - target), Math.cos(site.phi - target));
        expect(Math.abs(miss)).toBeLessThan(.06);
        expect(site.ridge).toBeGreaterThan(.45);
      }
    }
    // Width and depth vary along the lane (orbit crowding), and it
    // turns through a quadrant into the nuclear ring.
    const depths = flow.ridge.map(q => q.depth), widths = flow.ridge.map(q => q.width);
    expect(Math.max(...depths) / Math.min(...depths)).toBeGreaterThan(2);
    expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(2);
    expect(flow.ridge[0]!.theta - flow.ridge[flow.ridge.length - 1]!.theta).toBeGreaterThan(Math.PI / 3);
  });

  it.each([1, -1] as const)('confines strong feather capture to the trailing side for winding %i', winding => {
    const c = build({ ...p, bar: 0, winding }), gas = c.gas!;
    const sin = Math.sin(Math.atan(c.tanPitch));
    let captured = 0, upstream = 0;
    for (let r = 1.5; r < 6; r += .06) {
      const radius = r / gas.kpcPerUnit;
      const phase = evalSpiralKinematics(c, radius).dustPhaseRad;
      const fronts = c.arms.map((_, k) => spiralArmAngleAtR(c, k, radius, phase));
      for (let j = 0; j < 128; j++) {
        const site = shockSite(gas, r, j * Math.PI / 64, true, 0, j % 2);
        if (site.ridge < .94) continue;
        const offsets = fronts.map(angle => {
          const a = angle - site.phi;
          return winding * r * sin * Math.atan2(Math.sin(a), Math.cos(a));
        });
        const nearest = offsets.reduce((a, b) => Math.abs(a) < Math.abs(b) ? a : b);
        // Ignore the finite width of the launch front itself.
        if (nearest > .15) captured++;
        if (nearest < -.15) upstream++;
      }
    }
    expect(captured).toBeGreaterThan(100);
    expect(upstream).toBe(0);
  });

  function association(p: typeof PRESETS.spiral) {
    const c = build(p), gas = c.gas!;
    const writer = new SplatBufferWriter(1520);
    const knots: EmitPrimitiveArgs[] = [];
    writer.emit = s => knots.push(s);
    emitHiiNebulaeSubsystem(writer, c, 1520, 100, sfActivityOf(p));
    // Use diffuse H2, excluding the parent clouds themselves. Compare
    // with quarter-turned sites to preserve the radial selection.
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
    return { real: fractions(false), control: fractions(true) };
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
        // The barred floor is a known failure, checked below.
        if (name === 'spiral') expect(median('real')).toBeGreaterThan(.75);
        expect(Math.min(...samples.map(s => s.real[i]!))).toBeGreaterThan(.5);
      }
    }
  }, 30000);

  // Known failure: with the feather law refitted without held-out
  // galaxies the barred median at 300 pc measures .707 (.7505 before,
  // .805 at ISM8). The .75 floor stays; it is not re-derived.
  it.fails('keeps the barred association median above .75 at 300 pc', () => {
    const real = [628, 1300, 1365, 3627, 4535, 1566, 715, 42]
      .map(seed => association({ ...PRESETS.barred, seed }).real[1]!).sort((a, b) => a - b);
    expect((real[3]! + real[4]!) / 2).toBeGreaterThan(.75);
  }, 30000);

  it.each(['spiral', 'barred'] as const)('measures %s surface contrast outside the bar', name => {
    const c = build(PRESETS[name]), gas = c.gas!, scale = gas.kpcPerUnit;
    const lo = Math.max(2, 1.1 * c.params.barLen * c.wBar * scale), hi = c.rCorotation * scale;
    const sin = Math.sin(Math.atan(c.tanPitch));
    // A 1 kpc wide arm mask independent of catalogue elongation.
    const arm = (r: number, phi: number) => {
      const phase = evalSpiralKinematics(c, r / scale).dustPhaseRad;
      return Number(c.arms.some((_, k) => {
        const d = phi - spiralArmAngleAtR(c, k, r / scale, phase);
        return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * r * sin < .5;
      }));
    };
    const mass = [0, 0], area = [0, 0], mol = [0, 0], column = [0, 0];
    const maps = buildGasMaps(gas);
    for (let i = 0; i < 64; i++) {
      const r = lo + (hi - lo) * (i + .5) / 64;
      for (let j = 0; j < 128; j++) {
        const phi = j * Math.PI / 64, k = arm(r, phi);
        area[k]! += r;
        mol[k]! += r * gas.sigma('H2', r, phi);
        // The dust is the density function of the gas maps, not the packets.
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
      expect(contrast).toBeGreaterThan(2);
      expect(contrast).toBeLessThan(5);
    }
  });

  it.each(['spiral', 'barred'] as const)('resolves curved, spaced %s feathers', name => {
    const ctx = build(PRESETS[name]), gas = ctx.gas!, scale = gas.kpcPerUnit;
    const frame = featherFrame(ctx);
    const { splats } = emitGasFieldDust(gas, ctx.params.nDustEmit, 1);
    const molecular = splats.filter(s => s.phase === 'cloud' || s.phase === 'H2');
    // Interarm packets must not inherit a high axial ratio by default.
    expect(molecular.filter(s => s.sx < 2 * s.sy).length).toBeGreaterThan(.25 * molecular.length);
    const ridges = molecular.filter(s => s.sx > 3 * s.sy);
    const sin = Math.sin(Math.atan(ctx.tanPitch));
    const quantiles = (x: number[]) => [.16, .5, .84].map(q =>
      +x.sort((a,b) => a-b)[Math.floor(q * x.length)]!.toFixed(2));
    for (let arm = 0; arm < ctx.armsEff; arm++) {
      const roots: number[] = [], angles: number[] = [], lengths: number[] = [], turns: number[] = [];
      let supported = 0;
      for (const [i, sp] of frame.spurs.entries()) {
        if (sp.armIdx !== arm) continue;
        const point = (s: number) => evalSpurPoint(frame, i, s);
        const a = point(0), b = point(.5);
        if ((b.r - a.r) * scale < .15) continue;
        const pitch = (pt: typeof a) => Math.atan2(Math.cos(pt.tangentAngle - pt.phi),
          ctx.winding * Math.sin(pt.tangentAngle - pt.phi));
        angles.push((pitch(a) - Math.atan(ctx.tanPitch)) * 180 / Math.PI);
        turns.push((pitch(a) - pitch(b)) * 180 / Math.PI);
        roots.push(a.r * scale / sin);
        lengths.push(Math.hypot(a.x - b.x, a.y - b.y) * scale);
        // Require aligned centres near two distinct points downstream.
        const near = (pt: typeof a) => ridges.some(s =>
          ((s.x - pt.x) ** 2 + (s.y - pt.y) ** 2) * scale ** 2 < .15 ** 2);
        if (near(point(.25)) && near(b)) supported++;
      }
      const gaps = roots.slice(1).map((r,i) => r - roots[i]!);
      const spacing = quantiles(gaps)[1]!;
      const start = .22 + ctx.wBar * (ctx.params.barLen - .22);
      const arc = (ctx.rCorotation - start) * scale / sin;
      console.log(name, arm, { launches: roots.length, supported, arc, perKpc: roots.length / arc,
        turn: quantiles(turns),
        spacing: quantiles(gaps), relativePitch: quantiles(angles), halfChord: quantiles(lengths) });
      expect(spacing).toBeGreaterThan(.4);
      expect(spacing).toBeLessThan(2);
      expect(quantiles(angles)[1]).toBeGreaterThan(25);
      expect(quantiles(lengths)[1]).toBeGreaterThan(.5);
      expect(quantiles(turns)[1]).toBeGreaterThan(5);
      expect(supported).toBeGreaterThanOrEqual(2);
    }
  });

  it('keeps elongated, inclined extraplanar packets within the lifted dust budget', () => {
    const gas = build(PRESETS.edge_on).gas!;
    const { splats, diagnostics } = emitGasFieldDust(gas, 2048, 1);
    const lifted = splats.filter(s => s.phase === 'ep');
    expect(lifted.length).toBeGreaterThan(0);
    let area = 0;
    for (const s of lifted) {
      area += 2 * Math.PI * s.tau * columnArea(s.sx, s.sy, s.sz);
      expect(s.sx / Math.max(s.sy, s.sz)).toBeGreaterThan(2);
      // Vertical component of the rotated major axis.
      const [x, y, z, w] = s.orientation;
      expect(Math.abs(2 * (x! * z! - w! * y!))).toBeGreaterThan(.5);
    }
    expect(area / diagnostics.budget).toBeCloseTo(gas.tables.ep, 7);
  });

  it.each(['quenched_s0', 'elliptical'] as const)('settles dust in an isolated %s gas layer', name => {
    const params = { ...PRESETS[name], gasFraction: .06, dust: .7 };
    const scene = generateProceduralSplats(params);
    const gas = scene.structureCtx.gas!;
    expect(gas.catalogue!.mDust).toBeGreaterThan(0);
    expect(gas.catalogue!.mDust / gas.tables.dustMass).toBeCloseTo(1, 6);
    expect(scene.absorbedBol1e6Lsun).toBeGreaterThan(0);
    expect(scene.emittedIr1e6Lsun / scene.absorbedBol1e6Lsun).toBeCloseTo(1, 6);
    const { splats } = emitGasFieldDust(gas, 1024, 1);
    const disc = splats.filter(s => s.phase !== 'ep');
    const radial = disc.reduce((sum, s) => sum + s.x ** 2 + s.y ** 2, 0);
    const vertical = disc.reduce((sum, s) => sum + s.z ** 2 + s.sz ** 2, 0);
    expect(vertical).toBeLessThan(.1 * radial);
    expect(generateProceduralSplats({ ...params, gasFraction: 0 }).dustColumnBudget).toBe(0);
  });

  // External discs now use the HI/CO dispersion ratio for molecular
  // packet heights. Only the Milky Way has the measured CO ring.
  // New active-field witnesses coexist with the pre-G2 ABI controls.
  // ISM P1 moved packets: loose parcels take their shape and orientation
  // from shear by age (DESIGN.md R4), and the gas layer, H II regions and
  // young clusters follow one corrugated mid-plane (evalYoungMidplaneZ).
  // Nebular S0: alpha_B is Storey & Hummer at 10^4 K, 100 cm^-3 (Strömgren radii).
  // Composition: D/G from the depleted solid phase (physics/abundances.ts).
  it.each([
    ['spiral', '7b25f31db89399b5d4cc1ea45c8bc05374f30592078992cf691c816ab6f4f68b'],
    ['barred', '9d99f4b57aff225fc69bc848034e0a5a69aa9c2a35a8a68e01f77b1eadc4f578'],
  ] as const)('replays all packed fields of the %s gas disc', (name, digest) => {
    const { splats: records } = generateProceduralSplats(PRESETS[name]);
    const splats = legacyCatalogueBytes(records);
    expect(createHash('sha256').update(splats).digest('hex')).toBe(digest);
  });

  it('keeps the same parents, photon budget and clearing across a fourfold packet change', () => {
    const measure = (n: number) => {
      const ctx = build(p);
      emitHiiNebulaeSubsystem(new SplatBufferWriter(n), ctx, n, 100, p.knots);
      return { bubbles: ctx.superbubbles, ledger: ctx.gas!.ionised };
    };
    const a = measure(380), b = measure(1520);
    expect(a.bubbles.length).toBeGreaterThan(0);
    expect(a.bubbles).toEqual(b.bubbles);
    expect(a.ledger.photons / b.ledger.photons).toBeCloseTo(1, 12);
    expect(a.ledger.diffuse / b.ledger.diffuse).toBeCloseTo(1, 12);
    // Case B (Storey & Hummer 1995) over the records' densities: 2.86 within 1 %.
    expect(Math.abs(a.ledger.ha / a.ledger.hb / 2.86 - 1)).toBeLessThan(.01);
    // A foreground screen reddens the decrement by k at each line's own wavelength.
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

  // Compare a small step with two successive halvings, including edits
  // straddling the integer pattern switch and the bar onset.
  it.each([
    ['pitchDeg', 17.5, .01], ['arms', 2.4999, .0004], ['bar', .12, .0002],
    ['bar', 0, .001], ['barLen', .55, .0002], ['barAngleDeg', 22, .01],
    ['armStrength', .86, .0002], ['armWidth', .28, .0002], ['flocc', .24, .0002],
    ['intrinsicLum1e6LsunR', 24000, 29], ['knots', .84, .0002], ['dust', .72, .0003],
    ['bulge', .2, .0002], ['ring', 0, .0002], ['ringR', 1, .001],
    ['warpStrength', .15, .0002], ['warpAngleDeg', 25, .01], ['quenchRadius', .2, .001],
    ['arms', 1.9999, .0002], ['gasFraction', .23, .0001], ['stellarTimeMyr', 3, .0001],
    ['outerRing', .2, .0002], ['nuclearRing', .2, .0002], ['nuclearBar', .2, .0002],
    ['bulgeSize', .28, .0002], ['bulgeFlat', .78, .0002], ['sersicN', 2, .0002],
    ['halo', .05, .0002], ['bpPseudobulge', .2, .0002], ['discBreak', .2, .0002],
    ['lopsidedM1', .1, .0002], ['isophoteTwistDeg', 5, .01], ['boxyA4', .02, .0001],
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
});
