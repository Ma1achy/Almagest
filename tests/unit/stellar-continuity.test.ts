import { BAR_Q, barShape } from '../../src/photometric/physics/stellar-bar';
import { ClusterFrame } from '../../src/photometric/subsystems/cluster-frame';
import { defaultCamera } from '../../src/core/camera';
import { VolumeKind } from '../../src/photometric/types';
import { expect, it } from 'vitest';
import { f16BitsToF32, generateGalaxySplats, generateProceduralSplats, PRESETS as ACCEPTED } from '../../src/photometric/procedural';
import { buildGalaxyScene } from '../../src/photometric/scene/galaxy-spec';
import { GalaxyPotential } from '../../src/photometric/physics/potential';
import { findScenario as accepted, withGenerator } from '../../src/photometric/presets';
import { stellarLight } from '../../src/photometric/scene/populations';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { galaxyInput, lightOfMass, stellarBudget, stellarML } from '../../src/photometric/physics/galaxy-model';
import { associationClock } from '../../src/photometric/subsystems/star-clusters';
import { metaArchetype, metaComponent, SplatComponent, Word, type ProceduralGalaxyParams } from '../../src/photometric/types';

const controls = {
  pitchDeg: 1, intrinsicLum1e6LsunR: 2928, gasFraction: .02, knots: .025, bar: .03,
  barWidth: .03, kpcPerUnit: .02, barLen: .02, barAngleDeg: 1, arms: .05, armWidth: .02, armStrength: .02, flocc: .02,
  vary: .02, bulge: .01, bulgeSize: .01, bulgeFlat: .01, sersicN: .05, halo: .01,
  ring: .02, outerRing: .02, ringR: .02, nuclearRing: .02, nuclearBar: .02,
  bpPseudobulge: .02, thick: .005, stellarMixing: .02, discBreakRadius: .04, discBreak: .05, stellarTimeMyr: .25,
  warpStrength: .02, warpAngleDeg: 1, lopsidedM1: .01, isophoteTwistDeg: 1,
  boxyA4: .002, coreBreak: .01, quenchRadius: .02, clumpVdi: .02,
  polarTiltDeg: 1, ramAngleDeg: 1, companions: .02,
} satisfies Partial<Record<keyof ProceduralGalaxyParams, number>>;
// These tests hold the measured laws (generator/index.ts), not the accepted look's.
const PRESETS = Object.fromEntries(Object.entries(ACCEPTED).map(([k, p]) => [k, { ...p, generator: 'measured' as const }])) as unknown as typeof ACCEPTED;
const findScenario = (id: string) => ({ params: withGenerator(accepted(id)!.params, 'measured') });
const host = { ...PRESETS.spiral, bar: .58, barWidth: .34, armWidth: .14, kpcPerUnit: 6, ring: .41, outerRing: .27, nuclearRing: .4,
  nuclearBar: .35, warpStrength: .32, gasFraction: .23, vary: .63, polarRing: .13,
  stellarMixing: .82, discBreakRadius: 2.45, discBreak: .2, warpAngleDeg: 25, ramAngleDeg: 135, polarTiltDeg: 84, ramPressure: .12, companions: .3, enableFractalDust: false, enableHiiNebulae: false };

/** The stars of one galaxy, without its gas: a ring or a wind would make a scene of several, each with a gas model of a second. */
const alone = (p: ProceduralGalaxyParams) => generateGalaxySplats(p, undefined, { exactBudgetMode: false, starburstGain: 1, dustBudget: p.nDustEmit });
function catalogue(p: ProceduralGalaxyParams, make: (p: ProceduralGalaxyParams) => { splats: Float32Array } = alone) {
  const {splats: f} = make(p);
  const w = new Uint32Array(f.buffer, f.byteOffset, f.length);
  const points = new Map<number, number[]>();
  for (let i = 0; i < f.length; i += 16) {
    const key = metaComponent(w[i+3]!) * 1e7 + w[i + Word.seed_id]!;
    const a = f[i+12]!;
    points.set(key, [f[i]!, f[i+1]!, f[i+2]!, a > 20 ? a : Math.log1p(Math.exp(a))]);
  }
  return points;
}

function distance(a: ReturnType<typeof catalogue>, b: ReturnType<typeof catalogue>) {
  let shift = 0, flux = 0, common = 0;
  for (const [id, v] of a) {
    flux += v[3]!;
    const q = b.get(id);
    if (!q) { shift += v[3]!; continue; }
    common++;
    shift += Math.abs(v[3]! - q[3]!) + Math.min(v[3]!, q[3]!) *
      Math.hypot(v[0]! - q[0]!, v[1]! - q[1]!, v[2]! - q[2]!);
  }
  for (const [id, v] of b) if (!a.has(id)) shift += v[3]!;
  return { change: shift / flux, retained: common / Math.min(a.size, b.size) };
}

it('keeps stellar IDs and converges under step subdivision', () => {
  const reference = catalogue(host);
  for (const [key, step] of Object.entries(controls)) {
    const value = (host as ProceduralGalaxyParams)[key as keyof ProceduralGalaxyParams] as number ?? 0;
    const sweep = [1, .5, .25, .125].map(h =>
      distance(reference, catalogue({...host, [key]: value + step * h})));
    for (let j = 1; j < sweep.length; ++j) {
      expect(sweep[j]!.retained, key).toBeGreaterThan(.995);
      expect(sweep[j]!.change, key).toBeLessThan(.78 * sweep[j-1]!.change + .00002);
    }
  }
});

it('advances an association in Myr and extinguishes it before slot reuse', () => {
  const start = associationClock(328, 13, 0);
  const birth = 72 - start.ageMyr;
  expect(associationClock(328, 13, birth - 1).ageMyr).toBeCloseTo(71);
  expect(associationClock(328, 13, birth).weight).toBeCloseTo(0);
  expect(associationClock(328, 13, birth + 1).generation).toBe(start.generation + 1);
});

it('recovers the assigned spheroid mass regardless of the other light pools', () => {
  for (const enableCameraStars of [false, true]) for (const bulge of [.04, .2, .63, .86]) {
    // A polar ring is a second disc with its part of the light: the share is that of the galaxy it goes round.
    const p = {...host, polarRing: 0, bulge, enableCameraStars};
    let luminosity = 0;
    for (const [key, point] of catalogue(p)) {
      if (Math.floor(key / 1e7) === SplatComponent.BULGE && key % 1e7 < 100000) luminosity += point[3]!;
    }
    expect(luminosity * 1e6 * stellarML(10, 0) / stellarBudget(p).stellarMass).toBeCloseTo(bulge, 5);
  }
});

it('gives a host with a polar ring the spheroid of its own mass, not of the ring\'s too', () => {
  const p = { ...host, bulge: .04, enableCameraStars: false }, scene = buildGalaxyScene(p), own = scene.galaxies[0]!.spec.params;
  expect(scene.galaxies).toHaveLength(2);
  let luminosity = 0;
  for (const [key, point] of catalogue(p, generateProceduralSplats)) if (Math.floor(key / 1e7) === SplatComponent.BULGE && key % 1e7 < 100000) luminosity += point[3]!;
  expect(luminosity * 1e6 * stellarML(10, 0) / stellarBudget(own).stellarMass).toBeCloseTo(.04, 5);
});

it('crossfades adjacent periodic forces at half an arm', () => {
  const force = (arms: number, phi = .57) => {
    const potential = new GalaxyPotential(galaxyInput({...host, arms}));
    return potential.perturbation(2 * potential.rd, phi, 12);
  };
  expect(force(2.5)).toBeCloseTo((force(2) + force(3)) / 2, 8);
  expect(force(2.5, .57 + Math.PI * 2)).toBeCloseTo(force(2.5), 8);
});

it('keeps the bar visible and the diffuse disc dominant in intrinsic r light', () => {
  for (const bar of [.6, .92]) {
    const p = { ...PRESETS.barred, bar, enableFractalDust: false };
    const points = catalogue(p);
    function share(component: number) {
      let light = 0;
      for (const [key, point] of points) {
        if (Math.floor(key / 1e7) === component) light += point[3]!;
      }
      return light / p.intrinsicLum1e6LsunR;
    }
    expect(share(SplatComponent.BAR)).toBeGreaterThan(.1);
    expect(share(SplatComponent.BAR)).toBeLessThan(.3);
    expect(share(SplatComponent.DISC)).toBeGreaterThan(.5);
  }
});

it('preserves spiral dust heating when the camera resolves the bright tail', () => {
  const diffuse = generateProceduralSplats({ ...PRESETS.spiral, enableCameraStars: false });
  const resolved = generateProceduralSplats({ ...PRESETS.spiral, enableCameraStars: true });
  expect(diffuse.resolvedStarLum1e6LsunR).toBe(0);
  expect(resolved.resolvedStarLum1e6LsunR).toBeGreaterThan(0);
  // The diffuse field stores its effective log age in half precision: 5.1e-5 apart on 24 December 2026.
  expect(Math.abs(resolved.absorbedBol1e6Lsun / diffuse.absorbedBol1e6Lsun - 1)).toBeLessThan(1e-4);
});

it('keeps compact clusters and expanding associations at physical sizes', () => {
  function radii(kpcPerUnit: number) {
    const { splats } = generateProceduralSplats({
      ...PRESETS.spiral, kpcPerUnit, enableFractalDust: false,
    });
    const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
    const pc: number[] = [];
    for (let i = 0; i < splats.length; i += 16) {
      const id = words[i + Word.seed_id]!;
      if (id >= 80000 && id < 90000 && metaComponent(words[i + Word.meta]!) === SplatComponent.CLUMP) {
        pc.push(1177 * kpcPerUnit * splats[i + Word.scale + 1]!);
      }
    }
    return pc.sort((a, b) => a - b);
  }
  const small = radii(4), large = radii(12);
  expect(small.length).toBeGreaterThan(500);
  expect(large).toHaveLength(small.length);
  for (const [q, lo, hi] of [[.1, 2, 5], [.5, 25, 95], [.9, 90, 160]] as const) {
    const i = Math.floor(q * small.length);
    expect(small[i]).toBeGreaterThan(lo);
    expect(small[i]).toBeLessThan(hi);
    expect(large[i]).toBeCloseTo(small[i]!, 4);
  }
});

it('retains a faint extended disc beyond a thin-disc truncation', () => {
  function outer(discBreak: number) {
    const points = catalogue({...PRESETS.spiral, discBreak, enableFractalDust: false});
    let thin = 0, thick = 0;
    for (const [key, v] of points) {
      if (Math.floor(key / 1e7) !== SplatComponent.DISC || Math.hypot(v[0]!, v[1]!) < 4 * .55) continue;
      if (key % 5 === 0) thick += v[3]!;
      else thin += v[3]!;
    }
    return { thin, thick };
  }
  const cut = outer(.85), extended = outer(-.35);
  expect(cut.thin).toBeLessThan(extended.thin / 2);
  expect(cut.thick).toBeGreaterThan(0);
  expect(cut.thick / cut.thin).toBeGreaterThan(extended.thick / extended.thin);
});

it('does not create a third harmonic in an axisymmetric field population', () => {
  const disc = catalogue({ ...PRESETS.spiral, bar: 0, arms: 0, armStrength: 0, enableFractalDust: false });
  // Select the unresolved field lane and measure m=3 in narrow radial bins.
  const bins = Array.from({length: 8}, () => ({ re: 0, im: 0, n: 0 }));
  for (const [key, [x, y]] of disc) {
    if (Math.floor(key / 1e7) !== SplatComponent.DISC || key % 5 !== 3) continue;
    const bin = bins[Math.floor((Math.hypot(x!, y!) - .4) / .12)];
    if (!bin) continue;
    const angle = 3 * Math.atan2(y!, x!);
    bin.re += Math.cos(angle);
    bin.im += Math.sin(angle);
    bin.n++;
  }
  const amplitude = bins.map(b => Math.hypot(b.re, b.im) / b.n);
  expect(amplitude.reduce((sum, a) => sum + a, 0) / bins.length).toBeLessThan(.2);
});

it('gives the bar its measured width, and light at both orbital turning points', () => {
  const p = { ...PRESETS.barred, seed: 1269899, barAngleDeg: 0, enableFractalDust: false };
  let total = 0, inner = 0, second = 0, left = 0, right = 0;
  for (const [key, point] of catalogue(p)) {
    if (Math.floor(key / 1e7) !== SplatComponent.BAR) continue;
    const x = point[0]! / p.barLen, y = point[1]! / p.barLen, light = point[3]!;
    total += light;
    if (Math.abs(x) < .4) {
      inner += light;
      second += light * y * y;
    }
    if (x < -.6) left += light;
    if (x > .6) right += light;
  }
  // The profile of physics/stellar-bar.ts over the same slice.
  let s0 = 0, s2 = 0;
  for (let i = 0; i < 40; i++) for (let j = 0; j < 100; j++) {
    const v = (j + .5) / 250, s = barShape((i + .5) / 100, v, BAR_Q);
    s0 += s; s2 += s * v * v;
  }
  expect(Math.sqrt(second / inner) / Math.sqrt(s2 / s0)).toBeGreaterThan(.9);
  expect(Math.sqrt(second / inner) / Math.sqrt(s2 / s0)).toBeLessThan(1.1);
  // What the profile itself has past .6 at each end, less the luck of the draw.
  let past = 0;
  for (let i = 0; i < 80; i++) for (let j = 0; j < 100; j++) past += 2 * barShape(.6 + (i + .5) / 200, (j + .5) / 250, BAR_Q) / 200 / 250;
  expect(Math.min(left, right) / total).toBeGreaterThan(.75 * past);
});

it('preserves the recent light odds of a disc without a gas model when ageing the underlying disc', () => {
  const p = { ...PRESETS.spiral, bulge: 0, gasFraction: 0 };
  const { activity, recentLight, discML } = stellarBudget(p);
  const fraction = .025 * activity;
  const odds = fraction * stellarML(9.5, 0) / ((1 - fraction) * stellarML(8.1, 0));
  expect(recentLight / (1 - recentLight)).toBeCloseTo(odds, 10);
  expect(discML).toBeCloseTo(recentLight * stellarML(8.1, 0) + (1 - recentLight) * stellarML(9.76, 0), 10);
});

it('lights a scene of a given mass by the stars it forms, and finds that mass again', () => {
  for (const p of [PRESETS.spiral, PRESETS.barred, PRESETS.elliptical, findScenario('milky_way')!.params, findScenario('real_m33')!.params]) {
    const { stellarMass, recentLight } = stellarBudget(p), ctx = buildGalaxyStructureContext(p), light = stellarLight(p, ctx);
    expect(lightOfMass(p, stellarMass).light / (p.intrinsicLum1e6LsunR * 1e6)).toBeCloseTo(1, 9);
    // The light drawn as stars under 1 Gyr is the light the mass was found with.
    if (p !== PRESETS.elliptical) expect((light.ob + light.hii + light.dispersed + light.field + light.resolved) / recentLight).toBeCloseTo(1, 1);
  }
});

it('recovers the assigned stellar mass from the packed SSPs', () => {
  for (const preset of [PRESETS.spiral, PRESETS.barred]) {
    const p = {...preset, enableCameraStars: false, enableStarClusters: false, enableHiiNebulae: false};
    const { splats, count } = generateProceduralSplats(p);
    const w = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
    let mass = 0, light = 0;
    for (let i = 0; i < count * 16; i += 16) {
      if (metaArchetype(w[i + Word.meta]!) !== VolumeKind.STELLAR) continue;
      const s = w[i + Word.spec01]!;
      const a = splats[i + Word.log_amp]!;
      const lr = a > 20 ? a : Math.log1p(Math.exp(a));
      mass += lr * stellarML(f16BitsToF32(s & 65535), f16BitsToF32(s >>> 16));
      light += lr;
    }
    expect(light / p.intrinsicLum1e6LsunR).toBeCloseTo(1, 5);
    // Allow for binary16 ages and metallicities.
    expect(mass * 1e6 / stellarBudget(p).stellarMass).toBeCloseTo(1, 2);
  }
});

it('keeps the spiral near the Bell et al. relation, on the Kroupa scale, at g-r = 0.6', () => {
  const p = PRESETS.spiral;
  const ml = stellarBudget(p).stellarMass / (p.intrinsicLum1e6LsunR * 1e6);
  expect(Math.abs(Math.log10(ml) - (-.306 + 1.097 * .6 + Math.log10(.61 / .7)))).toBeLessThan(.05);
});

it('builds a coherent outer m=1 response outside the narrow arm streams', () => {
  const p = {...PRESETS.barred, enableFractalDust: false};
  function amplitude(vary: number) {
    let re = 0, im = 0, total = 0;
    for (const [key, point] of catalogue({...p, vary})) {
      if (Math.floor(key / 1e7) !== SplatComponent.DISC || key % 5 === 1) continue;
      const r = Math.hypot(point[0]!, point[1]!);
      if (r < 2 * .55 || r > 3.5 * .55) continue;
      re += point[3]! * point[0]! / r;
      im += point[3]! * point[1]! / r;
      total += point[3]!;
    }
    return 2 * Math.hypot(re, im) / total;
  }
  expect(amplitude(.55)).toBeGreaterThan(amplitude(0) + .04);
});

it('depletes the unresolved young field inside a strong bar and bends both ends into the arms', () => {
  // Few points lie at an end: the four ends of the two windings are pooled.
  let leaning = 0, light = 0;
  for (const winding of [-1, 1] as const) {
    const p = { ...PRESETS.barred, winding, barAngleDeg: 0, enableFractalDust: false };
    let inner = 0, field = 0, bar = 0;
    const ends = [0, 0], lean = [0, 0];
    for (const [key, [x, y, , lum]] of catalogue(p)) {
      const component = Math.floor(key / 1e7);
      if (component === SplatComponent.DISC && key % 5 === 3) {
        field += lum!;
        if (Math.hypot(x!, y!) < .6 * p.barLen) inner += lum!;
      }
      if (component === SplatComponent.BAR) {
        bar += lum!;
        const side = Math.sign(x!);
        if (Math.abs(x!) > .75 * p.barLen) {
          const k = side > 0 ? 0 : 1;
          ends[k]! += lum!; lean[k]! += lum! * side * y! * winding / p.barLen;
        }
      }
    }
    expect(inner / field).toBeLessThan(.06);
    expect(Math.min(...ends) / bar).toBeGreaterThan(.01);
    leaning += lean[0]! + lean[1]!; light += ends[0]! + ends[1]!;
  }
  console.log('lean of the bar ends', leaning / light);
  expect(leaning / light).toBeGreaterThan(.01);
});

// Compact young knots are association member stars, not shrunken
// diffuse kernels: a kernel standing in for a complex reads as a puff.
it('keeps resolved young stars and a broad underlying stream just beyond each bar end', () => {
  const p = {...PRESETS.barred, seed: 1269899, barAngleDeg: 0};
  const {splats} = generateProceduralSplats(p);
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
  const compact = [0, 0], broad = [0, 0];
  const frame = new ClusterFrame(splats);
  frame.update({...defaultCamera(1280,800), orbitDistance: 100}, p.seed, .001, 4.73, 4);
  for (let j = 0; j < frame.members.count; j++) {
    const x = frame.members.buf[16*j]!, y = frame.members.buf[16*j+1]!;
    const r = Math.hypot(x,y);
    if (r >= p.barLen && r <= 1.35 * p.barLen) compact[x > 0 ? 1 : 0]!++;
  }
  for (let i = 0; i < splats.length; i += 16) {
    const id = words[i + Word.seed_id]!;
    const r = Math.hypot(splats[i]!, splats[i+1]!);
    if (r < p.barLen || r > 1.35 * p.barLen) continue;
    const side = splats[i]! > 0 ? 1 : 0;
    if (id < 400000 || id >= 410000 || id % 10 !== 6) continue;
    const major = splats[i + Word.scale]!;
    const vertical = splats[i + Word.scale + 2]!;
    if (major > .10 && vertical > .04) broad[side]!++;
  }
  expect(Math.min(...compact)).toBeGreaterThan(1);
  expect(Math.min(...broad)).toBeGreaterThan(5);
});

it('keeps lopsided packets and narrow-arm stellar light continuous across small edits', () => {
  const base = { ...host, bar: .83, armWidth: .11, lopsidedM1: .56, discBreak: -.25,
    discBreakRadius: 2.32, mergerSep: 1.1, mergerAngleDeg: 38, mergerMassRatio: .7 };
  const ref = catalogue(base);
  for (const [key, step] of Object.entries({
    pitchDeg: 1, bar: .01, barLen: .01, barWidth: .005, discBreak: .05,
    discBreakRadius: .03, mergerSep: .01, mergerAngleDeg: 1, mergerMassRatio: .01,
    vary: .01, thick: .002, warpStrength: .01, warpAngleDeg: 1, stellarTimeMyr: .1,
    armWidth: .01, lopsidedM1: .02, kpcPerUnit: .02,
  })) {
    const value = (base as ProceduralGalaxyParams)[key as keyof ProceduralGalaxyParams] as number ?? 0;
    const delta = (h: number) => distance(ref, catalogue({ ...base, [key]: value + h }));
    const full = delta(step);
    expect(full.retained, key).toBeGreaterThan(.995);
    expect(delta(step / 4).change, key).toBeLessThan(.45 * full.change + .00002);
  }
});
