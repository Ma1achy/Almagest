import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import distWgsl from '../../../src/engine/dist.wgsl?raw';
import packedLightWgsl from '../../../src/engine/volume/shaders/packed-light.wgsl?raw';
import {
  DIST_LIGHT, distFromDepth, distHard, distPlace, distScale, distToDepth,
} from '../../../src/engine/dist';
import { NEAR_M } from '../../../src/engine/surface/draws';
import { computeAdaptiveNearClipHr, defaultCamera } from '../../../src/core/camera';
import { drawnSeed, galaxySeed, starSeed, wordOf, type StarPlace } from '../../../src/universe/address';
import { vtCellSize } from '../../../src/universe/lattice';
import { at, convert, PC_PER_KM, PC_PER_KPC, type Vec3 } from '../../../src/core/frames';
import { keyOf } from '../../../src/universe/sky';
import { systemFrames } from '../../../src/engine/body/scene';
import { LADDERS } from '../../../src/kinds/small/ladder';
import { findScenario } from '../../../src/makers/galaxy/presets';
import { PopulationWeights } from '../../../src/makers/galaxy/scene/stellar-partition';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, Word } from '../../../src/makers/galaxy/types';
import { UniverseChanges } from '../../../src/names/changes';
import type { BareSession } from '../../../src/session/bare/session';
import { BareTravel } from '../../../src/session/bare/travel';
import { ensureParamDefaults, makeDefaultObs } from '../../../src/session/defaults';
import { openCatalogue } from '../../../src/universe/catalogue';
import { HOME, Universe, type Host } from '../../../src/session/universe';
import { SECOND, steps, UniverseClock, YEAR_S } from '../../../src/universe/clock';
import type { Call } from '../../../src/universe/pool';
import { flightFrames } from '../../../src/universe/scene-frames';
import { fake } from '../universe-fake';

const PC_M = 1000 / PC_PER_KM;
const KPC_KM = PC_PER_KPC / PC_PER_KM;
const GPC_M = 1e9 * PC_M;
const HORIZON_M = 14 * GPC_M;

describe('Time, scale handover, depth and light conservation', () => {
  it('passes the same time in one step and in sixty pictures', () => {
    const once = new UniverseClock(), frames = new UniverseClock();
    once.pass(1, 1);
    for (let i = 0; i < 60; i++) frames.pass(1 / 60, 1);
    expect(once.now).toBe(SECOND);
    expect(frames.now).toBe(once.now);
  });

  it('asks the catalogue for the time the clock says, a billion years back too', async () => {
    const clock = new UniverseClock();
    const host: Host = {
      params: ensureParamDefaults(structuredClone(findScenario('spiral').params)),
      camera: defaultCamera(800, 500), obs: makeDefaultObs(), qualityTier: 'desktop_96k', clock,
      markDirty() {}, markModelDirty() {}, setCameraMode() {},
      renderer: { universe: null, canPrepare: false, sceneState: () => 'shown' },
    };
    const calls: Call[] = [];
    const sky = new Universe(host, () => fake(calls), 1);
    try {
      clock.now = 0n;
      await sky.record({ galaxy: HOME });
      const past = steps(-1e9 * YEAR_S);
      clock.now = past;
      expect(clock.now).toBe(past);
      await sky.record({ galaxy: HOME });
      const epochs = calls.filter(c => c.method === 'record').map(c => c.args[1]);
      expect(epochs).toHaveLength(2); const gone = (epochs[0] as number) - (epochs[1] as number); expect(gone).toBeGreaterThan(306); expect(gone).toBeLessThan(330);
    } finally {
      sky.close();
    }
  });

  it('opens a star from its galaxy address and follows a solid world into its ground frame', () => {
    const galaxyAddr = { level: 10, cell: [1536, 3584, 1536] as [number, number, number], path: [0] };
    const gSeed = galaxySeed(1, galaxyAddr);
    const dSeed = drawnSeed(1, galaxyAddr);
    expect(Number.isSafeInteger(gSeed)).toBe(true);
    expect(Number.isSafeInteger(dSeed)).toBe(true);

    const camera = defaultCamera(800, 500);
    const params = ensureParamDefaults(structuredClone(findScenario('spiral').params));
    params.seed = dSeed;
    const session = {
      camera, clock: new UniverseClock(), params, address: keyOf(galaxyAddr),
      changes: new UniverseChanges({ seed: 1 }), flightFrames: () => flightFrames(1),
      gpu: { bodies: null as unknown }, flat: { heldStars: () => [] }, markDirty() {},
    };
    const travel = new BareTravel(session as unknown as BareSession, 1);
    const host = travel.stars;
    expect(host.inPicture).toBe(false);

    let landed = 0;
    const seeds = new Set<number>();
    for (let rank = 0; rank < 32; rank++) {
      const place: StarPlace = [8, -14, 22, 1, rank];
      const position = [place[1], place[2], place[3]].map(x => Math.fround((x + 0.5) * vtCellSize(place[0]))) as Vec3;
      camera.mode = 'fly';
      camera.flyQuat = [0, 0, 0, 1];
      camera.flyPos = [position[0], position[1], position[2] + 2];
      delete camera.place;
      const word = wordOf(place);
      expect(word).toBeGreaterThanOrEqual(0);
      const star = host.ofStar({ word, at: position, age: 4.6, metals: 0, light: 1, distance: 2, pixels: 0 });
      expect(star.seed).toBe(starSeed(gSeed, place));
      seeds.add(star.seed);
      host.open(star);
      expect(host.scene).not.toBeNull();
      expect(host.inPicture).toBe(false);
      expect(session.gpu.bodies).toBeNull();
      camera.flyPos = position;
      host.update();
      expect(host.inPicture).toBe(true);
      expect(session.gpu.bodies).toBe(host.scene);
      expect(host.scene!.spheres.some(s => s.temperatureK > 0 && s.albedo === undefined)).toBe(true);
      const planet = host.system!.bodies.find(b => b.kind === 'planet' && b.make === 'rock' && b.radius > 250000);
      if (!planet) continue;
      host.keep(planet.id);
      const frames = systemFrames(host.scene!);
      expect(frames.known.length).toBeGreaterThanOrEqual(2);
      const ground = frames.solid.find(s => s.frame.id.endsWith('/' + planet.id))!.ground;
      const here = at(ground, [0, 0, planet.radius + 2]);
      camera.flyPos = convert(here, travel.flightFrames().scene).offset;
      camera.place = { at: here, flyPos: [...camera.flyPos] };
      host.update();
      expect(host.scene!.spheres.find(s => s.id === planet.id)?.land).toBeDefined();
      expect(session.camera.place!.at.offset).toEqual(here.offset);
      landed++;
    }
    expect(seeds.size).toBe(32);
    expect(landed).toBeGreaterThan(0);
    host.close();
    expect(LADDERS.sand.least).toBe(1.7e-14);
    expect(LADDERS.sea.least).toBe(3.4e-15);

  });

  it('keeps strict f32 depth ordering from 1 cm to 14 Gpc in WGSL without a far plane', () => {
    const samples = Array.from({ length: 230 }, (_, i) => 0.01 * 10 ** (i / 8)).filter(x => x < HORIZON_M).concat(HORIZON_M);
    const code = `${distWgsl}
      @group(0) @binding(0) var<storage, read> input_t: array<f32>;
      @group(0) @binding(1) var<storage, read_write> out_d: array<f32>;
      @group(0) @binding(2) var<storage, read_write> out_t: array<f32>;
      @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
        let i = id.x;
        let t = dist_hard(input_t[i]);
        let z = dist_to_depth(t, 0.01, 1.0);
        out_d[i] = z;
        out_t[i] = dist_from_depth(z, 0.01, 1.0);
      }`;
    const inBuf = Float32Array.from(samples);
    const outDepth = new Float32Array(samples.length);
    const outBack = new Float32Array(samples.length);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [samples.length, 1, 1], {
      0: [inBuf, outDepth, outBack],
    });

    for (let i = 0; i < samples.length; i++) {
      const t = samples[i]!;
      expect(outDepth[i]!).toBeGreaterThan(0);
      expect(outDepth[i]!).toBeLessThanOrEqual(1);
      expect(Math.abs(outBack[i]! / distHard(t) - 1)).toBeLessThan(5e-7);
      expect(Math.abs(distFromDepth(distToDepth(t, 0.01, 1), 0.01, 1) / t - 1)).toBeLessThan(5e-7);
      if (i > 0) {
        expect(outDepth[i]!).toBeLessThan(outDepth[i - 1]!);
      }
    }
  });

  it('models the f32 km join from 5 cm to 10 kpc and exposes the near plane and single-scale soft limit', () => {
    const f = Math.fround;

    const surfaceKmFromEye = (zViewM: number, rayScale = 1.08): number => {
      if (zViewM < NEAR_M) return 0;
      const depth = f(f(NEAR_M) / f(zViewM));
      const slantM = f(f(f(NEAR_M) / depth) * f(rayScale));
      return f(slantM * f(1e-3));
    };

    const stone5cmKm = surfaceKmFromEye(0.05);
    const boulder10mKm = surfaceKmFromEye(10);
    const planetHorizonKm = f(120);
    const moonKm = f(384_400);
    const sunKm = f(149_597_870.7);
    const star10kpcKm = f(f(10) * f(KPC_KM));

    expect(stone5cmKm).toBeGreaterThan(0);
    expect(stone5cmKm).toBeLessThan(boulder10mKm);
    expect(boulder10mKm).toBeLessThan(planetHorizonKm);
    expect(planetHorizonKm).toBeLessThan(moonKm);
    expect(moonKm).toBeLessThan(sunKm);
    expect(sunKm).toBeLessThan(star10kpcKm);

    expect(surfaceKmFromEye(0.015)).toBe(0);

    expect(computeAdaptiveNearClipHr(defaultCamera())).toBeGreaterThanOrEqual(2e-4);

    const singleSoftScale = distScale(0.01, HORIZON_M);
    expect(distPlace(singleSoftScale, 42 - 0.01, DIST_LIGHT)).toBe(1);
    expect(distPlace(singleSoftScale, 1e20, DIST_LIGHT)).toBe(1);
  });

  it('conserves stellar population light across LOD fades and quantifies packed-light underflow below 2^-50 nMgy/px', () => {

    const baseCount = 6, dynCount = 8;
    const base = new Float32Array(baseCount * STRIDE);
    const dyn = new Float32Array(dynCount * STRIDE);
    const lumOf = (logAmp: number) => logAmp > 20 ? logAmp : Math.log1p(Math.exp(logAmp));

    let measuredSum = 0;
    for (let i = 0; i < baseCount; i++) {
      const logAmp = -1 + 0.7 * i;
      base[i * STRIDE + Word.log_amp] = logAmp;
      base[i * STRIDE + Word.dust_or_neb] = i === 0 ? -1 : 0.2;
      if (i === 0) measuredSum += lumOf(logAmp);
    }
    for (let i = 0; i < dynCount; i++) {
      dyn[i * STRIDE + Word.log_amp] = -0.5 + 0.4 * i;
    }

    const budget = 25.0;
    const pw = new PopulationWeights();
    pw.setResident(base);

    for (const fadeScale of [0.1, 0.5, 1.0]) {
      const fades = Float32Array.from({ length: baseCount + dynCount }, (_, i) =>
        i < baseCount ? 1 : fadeScale * ((i % 4) + 1) / 4);
      const weights = pw.compute(budget, base, dyn, fades, 0, baseCount + dynCount);
      expect(weights[0]).toBe(1);

      let totalLight = 0;
      for (let i = 0; i < baseCount + dynCount; i++) {
        const logAmp = i < baseCount ? base[i * STRIDE + Word.log_amp]! : dyn[(i - baseCount) * STRIDE + Word.log_amp]!;
        totalLight += weights[i]! * lumOf(logAmp);
      }
      expect(measuredSum).toBeLessThan(budget);
      expect(totalLight).toBeCloseTo(budget, 5);
    }

    const sky = openCatalogue({ seed: 1 });
    return Promise.all([sky.mean({ magnitude: 16 }), sky.mean({ magnitude: 22 })]).then(([shallow, deep]) => {

      expect(shallow[8 + 4]!).toBeGreaterThan(deep[8 + 4]!);

      const samples = [0, 2 ** -52, 2 ** -50.1, 2 ** -50, 1e-6, 1, 1e12, 2 ** 75];
      const words = new Uint32Array(samples.length);
      const unpacked = new Float32Array(samples.length);
      const code = `${packedLightWgsl}
        @group(0) @binding(0) var<storage, read> vals: array<f32>;
        @group(0) @binding(1) var<storage, read_write> words: array<u32>;
        @group(0) @binding(2) var<storage, read_write> out_r: array<f32>;
        @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
          let v = vals[id.x];
          let w = pack_light(vec3f(v, 0.5 * v, 0.25 * v));
          words[id.x] = w;
          out_r[id.x] = unpack_light(w).x;
        }`;
      new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [samples.length, 1, 1], {
        0: [Float32Array.from(samples), words, unpacked],
      });

      const PACKED_BLACK = 0x01000000;
      expect(words[0]).toBe(PACKED_BLACK);
      expect(words[1]).toBe(PACKED_BLACK);
      expect(words[2]).toBe(PACKED_BLACK);
      expect(unpacked[0]).toBe(0);
      expect(unpacked[1]).toBe(0);
      expect(unpacked[2]).toBe(0);

      for (let i = 3; i < samples.length; i++) {
        expect(Math.abs(unpacked[i]! / samples[i]! - 1)).toBeLessThan(1 / 255);
      }
    });
  });
});
