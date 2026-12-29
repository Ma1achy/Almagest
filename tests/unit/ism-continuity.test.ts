import { legacyCatalogueBytes } from './volume-catalogue';
import { createHash } from 'node:crypto';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { buildGasMaps } from '../../src/photometric/physics/dust/gas-maps';
import { mapColumn } from '../../src/photometric/physics/dust/density';
import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/photometric/generated/config';
import { shockSite } from '../../src/photometric/physics/gas/gas-field';
import { featherPaths } from '../../src/photometric/physics/gas/feathers';
import { randF32 } from '../../src/core/rng';
import { molecularSite } from '../../src/photometric/physics/gas/clouds';
import { columnArea } from '../../src/photometric/physics/dust-budget';
import {
  evalSpiralKinematics, spiralArmAngleAtR, buildGalaxyStructureContext as build,
} from '../../src/photometric/subsystems/galaxy-field';
import { emitHiiNebulaeSubsystem } from '../../src/photometric/subsystems/hii-nebulae';
import { emitGasFieldDust } from '../../src/photometric/subsystems/gas-dust';
import { SplatBufferWriter, type EmitPrimitiveArgs } from '../../src/photometric/subsystems/writer';
import { nebularFraction, recombination, stromgrenPc } from '../../src/photometric/physics/gas/ionisation';
import { sfActivityOf } from '../../src/photometric/scene/populations';
import { defaultCamera } from '../../src/core/camera';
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

  it('keeps the dust scale length beyond the stellar one', () => {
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
    // Feathers may reach the back of the next arm, so follow each one from
    // the arm that sheds it: every step away from that arm trails the pattern.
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
    // On H2 denser than the mean of its own ring: arms and lanes only, not the finer patches the sites also follow.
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
    // Light near a lane over the molecular gas of the same rings near one: 1 for births that only sample the gas. `placed`: where else the regions might stand on their rings.
    const near = (x: number, y: number) => lanes.some(s => ((s.x - x) ** 2 + (s.y - y) ** 2) * gas.kpcPerUnit ** 2 < .09);
    const rings = knots.flatMap((k, i) => {
      const r = Math.hypot(k.x, k.y), light = k.lum1e6Lsun * k.dustOrNeb; if (k.microDetail < 2 || r < .35) return [];
      const at = Array.from({ length: 96 }, (_, j) => { const a = (j + .5) * Math.PI / 48; return { a, h: h2(r * gas.kpcPerUnit, a), n: near(r * Math.cos(a), r * Math.sin(a)) }; }), all = at.reduce((q, x) => q + x.h, 0);
      return [{ i, r, phi: Math.atan2(k.y, k.x), light, at, all, gas: at.reduce((q, x) => q + (x.n ? x.h : 0), 0) / all }];
    });
    const overGas = (placed: (q: typeof rings[number]) => number) => rings.reduce((q, x) => { const a = placed(x); return q + (near(x.r * Math.cos(a), x.r * Math.sin(a)) ? x.light : 0); }, 0) / rings.reduce((q, x) => q + x.light * x.gas, 0);
    const chance = (i: number, lane: number) => randF32(p.seed, 78, i, lane);
    // Gas goes round against the arms' winding.
    const lag = (kpc: number) => overGas(q => q.phi - c.winding * kpc / (q.r * gas.kpcPerUnit));
    const births = { real: overGas(q => q.phi), random: overGas(q => 2 * Math.PI * chance(q.i, 0)), sampled: overGas(q => { let left = chance(q.i, 1) * q.all; return q.at.find(x => (left -= x.h) <= 0)?.a ?? 0; }), half: lag(.5), late: lag(1) };
    return { births, real: fractions(false), control: fractions(true), dense: dense(false), denseControl: dense(true), born: born / sites, random: random / sites };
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
        // The barred disc is held to its gas instead, below.
        if (name === 'spiral') expect(median('real')).toBeGreaterThan(.75);
      }
    }
    // A disc can hold most of its young light in some twenty regions, and the packets know nothing
    // of the maps' patches the regions sit in, so single seeds are checked against the gas itself.
    console.log(name, 'on dense H2', samples.map(s => s.dense), 'quarter turn', samples.map(s => s.denseControl));
    // Over 40 seeds: births (counted singly) on dense gas .67-.82 in the spiral, .51-.76 in the barred disc, and
    // .20-.38 at random places of the same rings. Seven to sixty regions hold most of a disc's light, so its
    // share scatters more: from .47 in both, medians .88 and .83.
    const least = name === 'spiral' ? .6 : .45;
    for (const s of samples) { expect(s.dense).toBeGreaterThan(.45); expect(s.born).toBeGreaterThan(least); expect(s.random).toBeLessThan(.42); }
    expect(samples.map(s => s.dense).sort((a, b) => a - b)[3]!).toBeGreaterThan(.7);
    const mean = (key: 'dense' | 'denseControl') => samples.reduce((q, s) => q + s[key], 0) / samples.length;
    expect(mean('dense')).toBeGreaterThan(2 * mean('denseControl'));
  }, 30000);

  /**
   * Young light keeps to the lanes more than the gas it is born from: within 300 pc of one lies this many times the share that the molecular gas of the same rings has there.
   * It stands for a floor of .65 on the light's own share in the barred disc. That number was no measurement: 165dd8349 took it from the model's own median, .69, and the share falls whenever
   * the gas between the lanes is put right, with births that follow the gas as before (light .62 to .55, gas .38 to .32, one over the other 1.70 to 1.66). No measurement stands behind
   * these two floors either: they say that births still gather in the lanes. They are blunt against a lag: half a kiloparsec along the ring passes, a whole one does not.
   * Next step: hold regions and clouds to the correlation measured in M33 and M31 (Peltonen+2023 arXiv:2305.03618): clusters up to 10 Myr stand with clouds, from about 18 Myr
   * on they do not; 4 to 6 Myr inside the cloud, then a drift of 5 to 10 km/s.
   */
  it.each([['barred', 1.4], ['spiral', 1.2]] as const)('%s: births gather in the lanes more than their gas does', (name, floor) => {
    const all = [628, 1300, 1365, 3627, 4535, 1566, 715, 42].map(seed => association({ ...PRESETS[name], seed }).births);
    const median = (k: keyof typeof all[number]) => { const v = all.map(x => x[k]).sort((a, b) => a - b); return (v[3]! + v[4]!) / 2; };
    console.log(name, 'young light over gas near lanes', Object.fromEntries((['real', 'random', 'sampled', 'half', 'late'] as const).map(k => [k, +median(k).toFixed(2)])));
    expect(median('real')).toBeGreaterThan(floor);
    // The measure tells what it is for: places drawn from the gas give 1; spread evenly round their rings, or 1 kpc behind the gas, births fail.
    expect(Math.abs(median('sampled') - 1)).toBeLessThan(.15);
    expect(median('random')).toBeLessThan(.7);
    expect(median('late')).toBeLessThan(floor);
  }, 60000);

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
      // Molecules form where the arm shields them, so their contrast exceeds
      // the dust's. M31's western arms reach 20 in CO (Nieten+2006 astro-ph/0512563).
      expect(contrast).toBeGreaterThan(2);
      expect(contrast).toBeLessThan(values === mol ? 8 : 5);
    }
  });

  it.each(['spiral', 'barred'] as const)('resolves curved, spaced %s feathers', name => {
    const ctx = build(PRESETS[name]), gas = ctx.gas!, scale = gas.kpcPerUnit;
    const paths = [...featherPaths(ctx, gas.model).values()].filter(p => p.points.length > 5);
    const { splats } = emitGasFieldDust(gas, ctx.params.nDustEmit, 1);
    const molecular = splats.filter(s => s.phase === 'cloud' || s.phase === 'H2');
    // Interarm packets must not inherit a high axial ratio by default.
    expect(molecular.filter(s => s.sx < 2 * s.sy).length).toBeGreaterThan(.2 * molecular.length);
    const arm = Math.atan(ctx.tanPitch), corotation = ctx.rCorotation * scale;
    const quantiles = (x: number[]) => [.16, .5, .84].map(q => +x.sort((a, b) => a - b)[Math.floor(q * x.length)]!.toFixed(2));
    for (let k = 0; k < ctx.armsEff; k++) {
      const roots: number[] = [], angles: number[] = [], turns: number[] = [], lengths: number[] = [];
      for (const { arm: host, points } of paths) {
        // Gas leaves the arm outwards inside corotation, inwards outside it.
        if (host !== k) continue;
        if (points[0]!.r > corotation) points.reverse();
        const inner = points[0]!, outer = points[points.length - 1]!;
        const middle = points[points.length >> 1]!;
        // From the ring, trailing positive.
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
      // Square to the arm where they leave it, trailing more and more with the shear.
      expect(quantiles(angles)[1]).toBeGreaterThan(40);
      expect(quantiles(angles)[1]).toBeLessThan(100);
      expect(quantiles(turns)[1]).toBeGreaterThan(0);
      expect(quantiles(lengths)[1]).toBeGreaterThan(.5);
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
  // 24 December: the arm table in single precision.
  it.each([
    ['spiral', 'e801aa26a76f146b3456607adc3c2547b24b285ac30ca4012cbe525d158705eb'],
    ['barred', '329cef8797471eff3e0b0cc22d44bd415128c1a28f8ea134df0314833bd0c644'],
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
  // A few loose parcels jump where a superbubble takes another site (5 of 892
  // between pitch 17.505 and 17.51 at the spiral's mass), so the points lie between such places.
  it.each([
    ['pitchDeg', 17.4, .01], ['arms', 2.4999, .00005], ['bar', .12, .0002],
    ['bar', 0, .0001], ['barLen', .55, .0002], ['barAngleDeg', 22, .01],
    ['armStrength', .86, .0002], ['armWidth', .28, .0002], ['flocc', .24, .0002],
    ['intrinsicLum1e6LsunR', 24000, 29], ['knots', .84, .0002], ['dust', .72, .0003],
    ['bulge', .2, .0002], ['ring', 0, .0002], ['ringR', 1, .001],
    ['warpStrength', .15, .0002], ['warpAngleDeg', 25, .01], ['quenchRadius', .2, .001],
    ['arms', 1.9999, .0002], ['gasFraction', .23, .0001], ['stellarTimeMyr', 3, .0001],
    ['outerRing', .2, .0002], ['nuclearRing', .2, .0002], ['nuclearBar', .2, .0002],
    ['bulgeSize', .28, .0002], ['bulgeFlat', .78, .0002], ['sersicN', 2, .0002],
    ['halo', .05, .0002], ['bpPseudobulge', .2, .0002], ['discBreak', .2, .0002],
    ['lopsidedM1', .11, .00005], ['isophoteTwistDeg', 5, .01], ['boxyA4', .02, .0001],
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
