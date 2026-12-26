import { describe, expect, it } from 'vitest';
import { mappedStars } from '../../src/engine/volume/starlight';
import { cameraFocalPx, projectPoint3DToScreen, type CameraState } from '../../src/core/camera';
import { MILKY_WAY, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION, galacticDirection, sunPose } from '../../src/makers/galaxy/milky-way';
import { findScenario, withGenerator } from '../../src/makers/galaxy/presets';
import { galaxyInput, stellarBudget } from '../../src/makers/galaxy/physics/galaxy-model';
import { params as physics } from '../../src/makers/galaxy/physics/data/params';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';
import { buildGalaxyStructureContext, evalSpiralResponse, spiralArmAngleAtR } from '../../src/makers/galaxy/subsystems/galaxy-field';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, VolumeKind, Word, metaArchetype } from '../../src/makers/galaxy/types';
import { f16BitsToF32 } from '../../src/makers/galaxy/procedural';
import sed from '../../src/generated/default_sed_v2.json';
import { RendererSession, defaultSessionState } from '../../src/session/renderer-session';

const mw = findScenario('milky_way');
// These tests hold the measured laws (makers/galaxy/generator/index.ts), not the accepted look's.
const p = withGenerator(mw.params, 'measured');
const kpc = (units: number) => units * MILKY_WAY_KPC_PER_UNIT;

describe('Milky Way scenario', () => {
  it('is the default scene, seen from the Sun toward Sgr A*', () => {
    const {params, camera, obs} = defaultSessionState(960, 640);
    expect(params.seed).toBe(p.seed);
    expect(camera.mode).toBe('fly');
    expect(camera.flyPos).toEqual(SUN_POSITION);
    expect(camera.fovYDeg).toBe(MILKY_WAY.panoramaFovYDeg);
    // The optical axis points at the Galactic Centre, the origin.
    const centre = projectPoint3DToScreen(camera, 0, 0, 0)!;
    expect(centre[0]).toBeCloseTo(480, 6);
    expect(centre[1]).toBeCloseTo(320 + cameraFocalPx(camera) * SUN_POSITION[2] / SUN_POSITION[0], 3);
    // The Milky Way is the scene. Its foreground layers would count it twice.
    expect(obs.enableForegroundStars).toBe(false);
    expect(obs.cirrusStrength).toBe(0);
  });

  it('places the Sun at R0 and z0, and converts the literature masses', () => {
    expect(kpc(SUN_POSITION[0])).toBeCloseTo(8.2, 9);
    expect(kpc(SUN_POSITION[2]) * 1000).toBeCloseTo(20.8, 6);
    expect(galaxyScale(p)).toBeCloseTo(2.6 / 0.55, 9);
    const budget = stellarBudget(p);
    expect(budget.stellarMass / 1e10).toBeCloseTo(5, 6);
    expect(budget.bulgeFraction * budget.stellarMass / 1e10).toBeCloseTo(1.28, 6);
    expect(kpc(p.barLen)).toBeCloseTo(5, 9);
    expect(p.arms).toBe(4);
  });

  it('winds four arms at the literature pitch with the Sun between Sagittarius-Carina and Perseus', () => {
    const ctx = buildGalaxyStructureContext(p);
    expect(Math.atan(ctx.tanPitch) * 180 / Math.PI).toBeCloseTo(MILKY_WAY.pitchDeg, 1);
    const ridges: number[] = [];
    let previous = 0, rising = false;
    for (let r = 1; r < 3.1; r += .004) {
      const v = evalSpiralResponse(ctx, r, 0).ridge;
      if (v < previous && rising && previous > .15) ridges.push(kpc(r));
      rising = v > previous;
      previous = v;
    }
    const nearest = (target: number) => Math.min(...ridges.map(r => Math.abs(r - target)));
    // Reid et al. 2019 along the Sun-GC line: Sagittarius-Carina about 6.6
    // kpc, Local about 8.6-8.9 kpc, Perseus about 9.9 kpc.
    expect(nearest(6.6)).toBeLessThan(.25);
    expect(nearest(8.8)).toBeLessThan(.25);
    expect(nearest(9.85)).toBeLessThan(.25);
    expect(evalSpiralResponse(ctx, SUN_POSITION[0], 0).ridge).toBeLessThan(.05);
  });

  it('puts the near end of the bar at positive longitude, rotates toward l = 90 and trails its arms', () => {
    const angle = p.barAngleDeg * Math.PI / 180;
    const end = [p.barLen * Math.cos(angle), p.barLen * Math.sin(angle), 0];
    const toEnd = end.map((x, i) => x - SUN_POSITION[i]!);
    const l = Math.atan2(toEnd[1]!, -toEnd[0]!) * 180 / Math.PI;
    expect(l).toBeGreaterThan(0);
    // Galactic longitude increases to the left on the rendered sky.
    const camera = {...defaultSessionState(960, 640).camera, ...sunPose(0, 0)} as CameraState;
    expect(projectPoint3DToScreen(camera, end[0]!, end[1]!, end[2]!)![0]).toBeLessThan(480);
    // The emitter spins about -winding z (makers/galaxy/scene/deformation.ts).
    const spin = [0, 0, -(p.winding ?? 1)];
    const velocity = [spin[1]! * SUN_POSITION[2] - spin[2]! * SUN_POSITION[1], spin[2]! * SUN_POSITION[0] - spin[0]! * SUN_POSITION[2], 0];
    const toward90 = galacticDirection(90, 0);
    expect(velocity[0]! * toward90[0] + velocity[1]! * toward90[1]).toBeGreaterThan(0);
    // Trailing: arm azimuth falls behind the rotation with radius.
    const ctx = buildGalaxyStructureContext(p);
    const sense = Math.sign(spin[2]!);
    expect(sense * (spiralArmAngleAtR(ctx, 0, 2.4) - spiralArmAngleAtR(ctx, 0, 1.6))).toBeLessThan(0);
  });

  it('locks the gas and star-formation figures the engine derives', () => {
    const phases = galaxyInput(p).phases!;
    const sfr = phases.mH2 / phases.depletion;
    // Licquia & Newman 2015 1.65 +- 0.19, Chomiuk & Povich 2011 1.9 +- 0.4.
    expect(sfr).toBeGreaterThan(1.6);
    expect(sfr).toBeLessThan(2.1);
    // Heyer & Dame 2015 H2 1e9 and Kalberla & Kerp 2009 HI 8e9, with helium.
    expect(phases.mH2 / 1.36e9).toBeCloseTo(1, 2);
    expect(phases.mH2 / phases.mHI).toBeCloseTo(.125, 3);
    // t_dep = mH2 / SFR, about 0.8 Gyr, against the 2.2 Gyr generic prior.
    expect(phases.depletion / 1e9).toBeCloseTo(.82, 2);
    expect(physics.depletion).toBe(2.2e9);
  });

  it('returns the foreground sky layers when another scenario follows it, but not after a link', () => {
    const open = (scenarioId?: string, state = defaultSessionState(640, 480)) => {
      const session = Object.assign(Object.create(RendererSession.prototype), state,
        {activeScenario: mw, scenarioSky: {}, qualityTier: 'desktop_96k', renderer: {freshScene() {}}}) as RendererSession;
      if (scenarioId) (session as unknown as {useScenario(s: unknown): void}).useScenario(findScenario(scenarioId));
      return session;
    };
    const session = open('milky_way');
    expect(session.obs.enableForegroundStars).toBe(false);
    // Only a galaxy seen from Earth has the Milky Way's stars before it.
    session.applyPreset('spiral');
    expect(session.obs.enableForegroundStars).toBe(false);
    session.applyPreset('real_m31');
    expect(session.obs.enableForegroundStars).toBe(true);
    session.applyPreset('spiral');
    expect(session.obs.enableForegroundStars).toBe(false);
    expect(session.obs.cirrusStrength).toBe(defaultSessionState(640, 480, 'spiral').obs.cirrusStrength);
    expect(session.camera.mode).toBe('orbit');
    session.applyPreset('milky_way');
    expect(session.obs.enableForegroundStars).toBe(false);
    expect(session.camera.flyPos).toEqual(SUN_POSITION);
    // A saved link carries the user's own sky toggles; a preset change keeps them.
    const link = open(undefined, defaultSessionState(640, 480, 'barred'));
    link.obs.enableForegroundStars = true;
    link.obs.cirrusStrength = .5;
    link.applyPreset('spiral');
    expect(link.obs.enableForegroundStars).toBe(true);
    expect(link.obs.cirrusStrength).toBe(.5);
  });
});

it('draws the far ultraviolet the star formation rate implies', () => {
  // Kennicutt & Evans (2012): log SFR = log(nu L_nu, FUV) - 43.35, over 0.1-0.2 um (ln 2 of nu L_nu).
  const p = withGenerator(findScenario('milky_way')!.params, 'measured'), g = generateProceduralSplats(p);
  const w = new Uint32Array(g.splats.buffer, g.splats.byteOffset, g.splats.length);
  const lam = sed.scrubber.wavelength_um as number[], ages = sed.grids.log10_age_yr, solar = sed.scrubber.star_cont[3]!;
  const uv = solar.map(s => lam.reduce((t, l, i) => !i || l >= .2 ? t : t + s[i]! * 2.998e14 * (1 / lam[i - 1]! - 1 / l), 0)
    * 4 * Math.PI * 3.0857e19 ** 2 * 3631e-23 * 10 ** (-.4 * 4.65) / 3.828e33);
  let total = 0;
  for (let i = 0; i < g.count; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS, a = g.splats[o + Word.log_amp]!, kind = metaArchetype(w[o + Word.meta]!);
    if (a < -16 || (kind !== VolumeKind.STELLAR && kind !== VolumeKind.CLUSTER && kind !== SplatArchetype.HII_NEBULA)) continue;
    const age = Math.min(10.15, Math.max(6, f16BitsToF32(w[o + Word.spec01]! & 65535)));
    let j = 0;
    while (j < ages.length - 2 && ages[j + 1]! < age) j++;
    const f = (age - ages[j]!) / (ages[j + 1]! - ages[j]!);
    total += (a > 20 ? a : Math.log1p(Math.exp(a))) * ((1 - f) * uv[j]! + f * uv[j + 1]!);
  }
  // The clusters of regions with a map of their own are in no packet.
  for (const c of mappedStars(g.structureCtx)) {
    const age = Math.min(10.15, Math.max(6, c.logAge));
    let j = 0;
    while (j < ages.length - 2 && ages[j + 1]! < age) j++;
    const f = (age - ages[j]!) / (ages[j + 1]! - ages[j]!);
    total += c.light1e6LsunR * ((1 - f) * uv[j]! + f * uv[j + 1]!);
  }
  const wanted = p.starFormationRate! * 10 ** 43.35 / 3.828e33 * Math.LN2 / 1e6;
  console.log(`FUV ${total.toFixed(0)} of ${wanted.toFixed(0)} (1e6 L_sun)`);
  expect(total / wanted).toBeGreaterThan(.85);
  expect(total / wanted).toBeLessThan(1.2);
});
