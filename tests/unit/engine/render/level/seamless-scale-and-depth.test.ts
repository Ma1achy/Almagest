import { describe, expect, it, vi } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import distWgsl from '../../../../../src/engine/render/points/dist.wgsl?raw';
import packedLightWgsl from '../../../../../src/engine/render/volume/light/packed.wgsl?raw';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { drawnSeed, galaxySeed, starSeed, wordOf } from '../../../../../src/universe/address/index';
import { positionAt, convert, PC_PER_KM } from '../../../../../src/core/physics/frames/coordinates';
import { keyOf } from '../../../../../src/universe/sky/index';
import { systemFrames } from '../../../../../src/engine/simulate/worlds/scene';
import { LADDERS } from '../../../../../src/makers/shared/small/ladder';
import { findScenario } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { PopulationWeights } from '../../../../../src/makers/cosmos/galaxy/scene/stellar/partition';
import { STELLAR_POINT_FLOATS as STRIDE, Word } from '../../../../../src/makers/cosmos/galaxy/types';
import { sessionFor } from '../frame/session';
import { BareTravel } from '../../../../../src/session/flight/travel';
import { galaxyScene } from '../../../../../src/session/galaxy/scene';
import { catalogueAt } from '../../../../../src/search/distance/addressed';
import { ensureParamDefaults, makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';
import { openCatalogue } from '../../../../../src/universe/catalogue/index';
import { NONE } from '../../../../../src/universe/common';
import { HOME, Universe, type Host } from '../../../../../src/session/universe';
import { SECOND, steps, UniverseClock, YEAR_S } from '../../../../../src/universe/time/clock';
import { TODAY } from '../../../../../src/universe/time/now';
import type { Call } from '../../../../../src/universe/web/pool';
import { fake } from '../../../universe/fake';
import { valueOf } from '../../../names/value';

const PC_M = 1000 / PC_PER_KM;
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

  it('opens a star from its galaxy address and follows a solid world into its ground frame', async () => {
    const galaxyAddr = HOME;
    const gSeed = galaxySeed(1, galaxyAddr);
    const dSeed = drawnSeed(1, galaxyAddr);
    expect(Number.isSafeInteger(gSeed)).toBe(true);
    expect(Number.isSafeInteger(dSeed)).toBe(true);

    const galaxy = valueOf(openCatalogue({ seed: 1 }).recordNow(galaxyAddr, TODAY.eta)).galaxy;
    const params = galaxyScene(galaxy, dSeed);
    const catalogue = valueOf(catalogueAt(1, NONE, TODAY, 0n).open(galaxyAddr));
    const candidates = catalogue.ring([0, 0, 0], 0).filter(star => star.light > 0 && !star.dead).slice(0, 32);
    const session = sessionFor(1, defaultCamera(800, 500), { params, address: keyOf(galaxyAddr) });
    const { camera } = session;
    const travel = new BareTravel(session, 1);
    const host = travel.stars;
    expect(host.inPicture).toBe(false);

    let landed = 0;
    const seeds = new Set<number>();
    for (const candidate of candidates) {
      const place = candidate.in!, position = candidate.at;
      camera.mode = 'fly';
      camera.flyQuat = [0, 0, 0, 1];
      camera.flyPos = [position[0], position[1], position[2] + 2];
      delete camera.place;
      const word = wordOf(place);
      expect(word).toBeGreaterThanOrEqual(0);
      const star = host.ofStar({ word, at: position, age: candidate.age, metals: candidate.metals, light: candidate.light, distance: 2, pixels: 0 });
      expect(star.seed).toBe(starSeed(gSeed, place));
      seeds.add(star.seed);
      await expect(host.open(star).ready).resolves.toMatchObject({ ok: true });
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
      const here = positionAt(ground, [0, 0, planet.radius + 2]);
      camera.flyPos = convert(here, travel.flightFrames().scene).offset;
      camera.place = { at: here, flyPos: [...camera.flyPos] };
      host.update();
      await vi.waitFor(() => { expect(host.scene!.spheres.find(s => s.id === planet.id)?.land).toBeDefined(); }, { timeout: 30_000 });
      expect(session.camera.place!.at.offset).toEqual(here.offset);
      landed++;
    }
    expect(seeds.size).toBe(32);
    expect(landed).toBeGreaterThan(0);
    host.close();
    expect(LADDERS.sand.least).toBe(1.7e-14);
    expect(LADDERS.sea.least).toBe(3.4e-15);

  }, 90_000);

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
      expect(Math.abs(outBack[i]! / inBuf[i]! - 1)).toBeLessThan(5e-7);
      expect(Math.abs(outBack[i]! / t - 1)).toBeLessThan(5e-7);
      if (i > 0) {
        expect(outDepth[i]!).toBeLessThan(outDepth[i - 1]!);
      }
    }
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
