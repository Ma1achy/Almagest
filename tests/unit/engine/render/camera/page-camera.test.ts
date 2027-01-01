import { describe, expect, it, vi } from 'vitest';
import { luminance } from '../../../../../src/core/physics/light/colour/luminance';
import { cones, planckThroughCones } from './cone-light';
import { resolveInstrumentRecord, listInstrumentRecords } from '../../../../../src/engine/render/camera/capture/presets';
import { AUTOMATIC, developedHere, instrumentByItself, pageInstrument, pageInstruments } from '../../../../../src/engine/render/camera/instruments';
import { lampsInScene } from '../../../../../src/engine/render/camera/lamps';
import { EyeSight } from '../../../../../src/engine/render/camera/lens/eye/sight.gpu';
import { CALM_EYE, humanEye } from '../../../../../src/engine/render/camera/lens/eye/record';
import { Glance, GLANCE_WORDS, readGlance } from '../../../../../src/engine/render/camera/meter/glance.gpu';
import { lightBelow, METER_WORDS, readMeter, stretchOf } from '../../../../../src/engine/render/camera/meter/histogram';
import { coneProjection, lightAsked } from '../../../../../src/engine/render/camera/page-light';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { packLightMatter } from '../../../../../src/engine/render/picture/pack';
import { frameSight } from '../../../../../src/engine/render/picture/projection';
import type { GpuCameraChain, GpuCameraStep, GpuRadianceTarget } from '../../../../../src/engine/render/picture/screen.gpu';
import { ChosenInstrument } from '../../../../../src/engine/render/camera/chosen.gpu';
import type { BareSession } from '../../../../../src/session/index';
import { eyeOf, holdEye, readEye } from '../../../../../src/session/flight/eye';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { pictureInstrument } from '../../../../../src/engine/render/picture/mode';
import { LOOK_COMPUTE_PIPELINES } from '../../../../../src/engine/render/camera/developed/chain.gpu';
import { simulated } from '../../../session/device';
import { nativeDevice } from './lens/native-device';

const VIEW = { width: 64, height: 48, focalPx: 60 };

describe('the instrument the page is seen through', () => {
  it('has one entry for each look and each record, and each can be resolved by its own name', async () => {
    const all = await pageInstruments(), ids = all.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(['plain', AUTOMATIC, instrumentByItself(true), instrumentByItself(false), 'eye', 'portra400', 'phone', 'garden-newton']));
    for (const { id } of all) expect((await pageInstrument(id))?.id, id).toBe(id);
    for (const { id } of listInstrumentRecords()) expect(developedHere(id), id).toBeUndefined();
    expect(await pageInstrument('hubble')).toBeDefined();
    expect(await pageInstrument('nothing')).toBeUndefined();
    for (const view of ['plain', 'signature', 'eye', 'portrait']) expect(developedHere(pictureInstrument(`light-picture/${view}`)!), view).toBeDefined();
  });

  it('turns the light of the three cones into the luminance the eye law gives, white at the white it is balanced to', () => {
    const eye = resolveInstrumentRecord('eye')!, [r0, r1, r2, g0, g1, g2, b0, b1, b2] = coneProjection(cones, eye)!;
    for (const kelvin of [3000, 5600, 9000]) {
      const [l, m, s] = planckThroughCones(kelvin), rgb = [r0 * l + r1 * m + r2 * s, g0 * l + g1 * m + g2 * s, b0 * l + b1 * m + b2 * s] as const;
      const cdM2 = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
      expect(cdM2 / luminance(kelvin), String(kelvin)).toBeGreaterThan(0.93);
      expect(cdM2 / luminance(kelvin), String(kelvin)).toBeLessThan(1.07);
      if (kelvin === 5600) for (const channel of rgb) expect(channel / cdM2).toBeCloseTo(1, 1);
    }
  });

  it('asks the light through the filters of a telescope, and through the cones for eye and phone', () => {
    expect(lightAsked(resolveInstrumentRecord('eye')!, undefined).bandIds).toEqual(['eye.l', 'eye.m', 'eye.s']);
    expect(lightAsked(resolveInstrumentRecord('phone')!, undefined).look).toBe('eye');
    const hubble = lightAsked(resolveInstrumentRecord('hubble')!, undefined);
    expect(hubble.look).toBeUndefined();
    expect(hubble.bandIds[0]).toContain('hst.acs');
  });

  it('finds the lamps of the picture and those beside it, but none behind a body', () => {
    const lampsWith = (blocked: boolean) => {
      const scene = new LightScene(VIEW, cones.bands, cones), up = 60 * Math.PI / 180;
      scene.add({ kind: 'point', address: 'in view', centreM: [1e9, 0, 1e10], radiusM: 0, irradianceWm2: [3, 3, 3] });
      scene.add({ kind: 'point', address: 'faint', centreM: [0, 0, 1e10], radiusM: 0, irradianceWm2: [1, 1, 1] });
      scene.addLamp({ address: 'beside', positionM: [0, -1e10 * Math.sin(up), 1e10 * Math.cos(up)], powerW: [1e22, 1e22, 1e22] });
      if (blocked) scene.add({ kind: 'surface', address: 'moon', shape: { type: 'sphere', centreM: [0, -1e8 * Math.sin(up), 1e8 * Math.cos(up)], radiusM: 1e7 }, emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0] });
      const packed = packLightMatter(scene, 1e9);
      if (!packed.ok) throw new Error(JSON.stringify(packed.error));
      return lampsInScene(packed.value, frameSight(), VIEW);
    };
    const seen = lampsWith(false);
    expect(seen.map(({ inView }) => inView)).toEqual([true, true, false]);
    expect(seen[0]).toMatchObject({ xPx: 38, yPx: 24, wattsPerM2: [3, 3, 3] });
    expect(seen[2]!.yPx).toBeLessThan(0);
    expect(seen[2]!.wattsPerM2[0]).toBeCloseTo(1e22 / (4 * Math.PI * 1e20), 3);
    expect(lampsWith(true).filter(({ inView }) => !inView)).toHaveLength(0);
  });

  it('measures the light of a lamp in the picture, the mean light and the nearest thing', () => {
    const [width, height, stride] = [64, 36, 64], native = nativeDevice(), plane = new Float32Array(stride * height * 4).fill(1), aux = new Float32Array(stride * height * 4);
    const buffers = [plane, aux].map(words => { const buffer = native.device.createBuffer({ size: words.byteLength, usage: 0 }); return { buffer, words }; });
    plane.set([900, 500, 100, 1], 4 * (10 * stride + 20));
    aux[4 * (5 * stride + 5)] = 7;
    for (const { buffer, words } of buffers) native.write(buffer, words);
    const glance = new Glance(native.device), spots = [{ id: 'a', xPx: 20.5, yPx: 10.5, radiusPx: 0.5 }, { id: 'b', xPx: 40, yPx: 20, radiusPx: 4 }];
    native.run(encoder => glance.encode(encoder, { buffer: buffers[0]!.buffer, width, height, stride }, buffers[1]!.buffer, spots));
    const rows = native.read(glance.out), read = readGlance(rows, spots);
    expect(rows).toHaveLength(GLANCE_WORDS);
    expect(read.lampRgb.get('a')).toEqual([900, 500, 100]);
    expect(read.lampRgb.get('b')![0]).toBeCloseTo(64, 3);
    expect(read.meanRgb[0]).toBeCloseTo(1 + 899 / (width * height), 4);
    expect(read.nearestDepthM).toBe(7);
  });

  it('stretches a survey picture between the shares its record names', () => {
    const words = new Uint32Array(METER_WORDS), pixels = 1000, tone = resolveInstrumentRecord('hubble')!.tone;
    words[100] = 900; words[140] = 90; words[200] = 10; words[256] = 1000;
    for (const bin of [100, 140, 200]) { words[324 + bin] = words[bin]! * 63.5; words[580 + bin] = words[bin]! * 63.5 ** 2; }
    const reading = readMeter(words, pixels), { blackFloor, whiteSpan } = stretchOf(reading, tone);
    expect(lightBelow(reading, 0.5)).toBeCloseTo(2 ** ((100.5 * 32) / 255 - 16), 9);
    expect(blackFloor).toBeCloseTo(lightBelow(reading, 0.5), 9);
    expect(whiteSpan! + blackFloor!).toBeCloseTo(2 ** ((200.5 * 32) / 255 - 16), 6);
    expect(stretchOf(reading, resolveInstrumentRecord('eye')!.tone)).toEqual({});
  });

  it('opens the eye over some frames, and eases from the quick spread into the fine one', () => {
    const native = nativeDevice(3), sight = new EyeSight(native.device, undefined, true), eye = humanEye();
    const [width, height, stride] = [48, 32, 48], plane = new Float32Array(stride * height * 4).fill(0.01);
    plane.set([400, 400, 400, 1], 4 * (16 * stride + 24));
    const input = native.device.createBuffer({ size: plane.byteLength, usage: 0 }), out = native.device.createBuffer({ size: plane.byteLength, usage: 0 });
    native.write(input, plane);
    const scene = { plane: { buffer: input, width, height, stride }, pixelRad: 0.0006, sources: [], meanRgb: [0, 0, 0] as const, adaptingCdM2: 5 }, counts: number[] = [];
    for (let k = 0, open = false; !open && k < 12; k++) {
      const before = native.dispatched.length;
      native.run(encoder => { open = sight.opens(encoder, eye, { ...CALM_EYE, momentS: k / 60 }, scene); });
      counts.push(native.dispatched.length - before);
    }
    expect(counts.at(-1)).toBe(0);
    expect(counts.length).toBeGreaterThan(4);
    expect(Math.max(...counts)).toBeLessThan(60);
    const seen: number[] = [];
    for (let k = 0; k < 24; k++) {
      native.run(encoder => { sight.encode(encoder, eye, { ...CALM_EYE, momentS: 0.2 + k / 60 }, scene, out); });
      seen.push(native.read(out)[4 * (16 * stride + 26)]!);
    }
    const steps = seen.slice(1).map((value, k) => Math.abs(value - seen[k]!)), whole = Math.abs(seen.at(-1)! - seen[0]!);
    expect(sight.finedOnce || sight.waiting === 0).toBe(true);
    expect(whole).toBeGreaterThan(0);
    expect(Math.max(...steps)).toBeLessThan(0.25 * whole + 1e-6);
  }, 120_000);
});

describe('changing the instrument', () => {
  function page() {
    const sim = simulated(), dispatched = vi.fn(), pass = { setPipeline: vi.fn(), setBindGroup: vi.fn(), dispatchWorkgroups: dispatched, end: vi.fn() }, fitted: GpuCameraChain<unknown, unknown, unknown>[] = [];
    const encoder = Object.assign(sim.encoder, { beginComputePass: () => pass, clearBuffer: vi.fn() }) as unknown as GPUCommandEncoder;
    Object.assign(sim.device, { createBuffer: ({ size }: { size: number }) => ({ size, destroy: vi.fn(), mapAsync: async () => {}, unmap: vi.fn(), getMappedRange: () => new ArrayBuffer(size) }) });
    let atS = 0;
    const chosen = new ChosenInstrument(sim.device, vi.fn(), vi.fn(), new FlatView(), (chain: unknown) => { fitted.push(chain as GpuCameraChain<unknown, unknown, unknown>); });
    const frame = { ...sceneFrame(4.7), id: 'one' }, frames = { scene: frame, known: [frame] };
    const see = (id?: string, away = 3) => chosen.see(undefined, id, { camera: { ...defaultCamera(64, 48), mode: 'fly', flyPos: [away, 0, 0], place: undefined }, frames, galaxy: 'one', bodies: null, moment: 0n, viewerS: atS += 1 / 60 });
    return { chosen, fitted, see, encoder, device: sim.device, dispatched };
  }
  const target = (device: GPUDevice): GpuRadianceTarget => ({ width: 64, height: 48, bands: cones.bands, channels: cones, buffer: device.createBuffer({ size: 64 * 48 * 48, usage: 0 }), bytes: 64 * 48 * 48, focalPx: 60 });

  it('loads and fits an eye only when it is asked for, and holds the picture before until it can see', async () => {
    const { chosen, fitted, see, encoder, device, dispatched } = page(), step = { encoder } as unknown as GpuCameraStep;
    expect(see('signature')?.look).toBe('signature');
    const idle = chosen.bytes;
    expect(fitted).toHaveLength(1);
    see('eye');
    expect(chosen.opening).toBe(true);
    expect(chosen.bytes).toBe(idle);
    await vi.waitFor(() => { see('eye'); expect(chosen.opening).toBe(false); }, 20_000);
    expect(fitted).toHaveLength(2);
    expect(see('eye')).toMatchObject({ look: 'eye', bandIds: ['eye.l', 'eye.m', 'eye.s'] });
    const eye = chosen.chain!, passes: number[] = [];
    expect(eye.takes()).toBe(true);
    for (let k = 0, held = true; held; k++) {
      expect(k).toBeLessThan(40);
      see('eye');
      dispatched.mockClear();
      held = eye.holds(target(device), step);
      passes.push(dispatched.mock.calls.length);
      await Promise.resolve();
    }
    expect(passes.length).toBeGreaterThan(4);
    const turn = eye.turn, optical = eye.optics(target(device), step);
    expect(optical.ok && eye.sensor(optical.value, step).ok).toBe(true);
    if (!optical.ok) return;
    expect(eye.look({ ...(optical.value as object), outputPlane: undefined, alreadySrgb: false, refCdM2: 1 }, step).ok).toBe(true);
    expect(eye.turn).toBe(turn + 1);
    expect(eye.reading.pupilMm).toBeGreaterThan(2);
    expect(see('plain')).toBeUndefined();
    expect(chosen.chain).toBeUndefined();
    expect(fitted).toHaveLength(3);
    expect(chosen.bytes).toBe(0);
  }, 60_000);

  it('spreads its first work over frames at 960 by 540, no pass and no frame of it larger than the bound', async () => {
    const { chosen, see, encoder, device, dispatched } = page(), step = { encoder } as unknown as GpuCameraStep, [width, height] = [960, 540];
    const bytes = width * height * 48, wide: GpuRadianceTarget = { ...target(device), width, height, focalPx: 580, bytes, buffer: device.createBuffer({ size: bytes, usage: 0 }) };
    see('eye');
    await vi.waitFor(() => { see('eye'); expect(chosen.opening).toBe(false); }, 20_000);
    const eye = chosen.chain!, frames: { passes: number; most: number; cells: number }[] = [];
    const counted = () => {
      const cells = dispatched.mock.calls.map(([x, y = 1]: number[]) => x! * y! * 64);
      frames.push({ passes: cells.length, most: Math.max(0, ...cells), cells: cells.reduce((sum, one) => sum + one, 0) });
      dispatched.mockClear();
    };
    for (let held = true; held && frames.length < 40;) { see('eye'); held = eye.holds(wide, step); if (held) counted(); await Promise.resolve(); }
    const opening = frames.length;
    for (let k = 0; k < 60; k++) {
      see('eye');
      eye.holds(wide, step);
      const optical = eye.optics(wide, step);
      if (optical.ok) eye.look(optical.value, step);
      counted();
      await Promise.resolve();
    }
    if (process.env.SHOW) console.log(opening, JSON.stringify(frames.slice(0, opening + 24)), JSON.stringify(frames.at(-1)));
    expect(Math.max(...frames.map(({ most }) => most))).toBeLessThanOrEqual(1024 * 1024);
    expect(Math.max(...frames.slice(0, opening).map(({ cells }) => cells))).toBeLessThan(2.4e7);
  }, 60_000);

  it('takes the portrait for a galaxy seen as a whole and the Signature look within it, unless one was chosen', async () => {
    const { chosen, see, device } = page(), made = vi.spyOn(device, 'createComputePipelineAsync');
    expect(see('plain')).toBeUndefined();
    expect(made).not.toHaveBeenCalled();
    expect(see(undefined, 9)?.look).toBe('portrait');
    expect(chosen.reading.through).toBe('hubble-portrait');
    await vi.waitFor(() => { expect(made).toHaveBeenCalledTimes(LOOK_COMPUTE_PIPELINES); });
    expect(see(undefined, 3)?.look).toBe('signature');
    expect(see('signature', 9)?.look).toBe('signature');
    expect(see('plain', 9)).toBeUndefined();
  });

  it('eases the shown picture into the next look, and lets the old one go', async () => {
    const { see, fitted, encoder, device } = page(), step = { encoder } as unknown as GpuCameraStep, made = vi.spyOn(device, 'createBuffer');
    see(undefined, 9);
    const looks = fitted[0]!, lit = target(device), run = () => {
      const optical = looks.optics(lit, step);
      if (!optical.ok) expect.fail(JSON.stringify(optical.error));
      looks.look(optical.value, step);
    };
    await vi.waitFor(() => { expect(looks.takes!(lit)).toBe(true); });
    run();
    const old = made.mock.results.find((_, i) => made.mock.calls[i]![0].label === 'Look screen')!.value as { destroy: () => void };
    see(undefined, 3);
    run();
    expect(old.destroy).not.toHaveBeenCalled();
    for (let k = 0; k < 40; k++) { see(undefined, 3); run(); }
    expect(old.destroy).toHaveBeenCalledTimes(1);
  });

  it('is kept with the saved picture, and goes back to the usual look when none was kept', () => {
    const session = { camera: { mode: 'fly', flyPos: [1, 2, 3], flyQuat: [0, 0, 0, 1], instrument: 'eye' }, markDirty: vi.fn(), leave: vi.fn() } as unknown as BareSession;
    const kept = readEye(JSON.stringify(eyeOf(session)))!;
    expect(kept.camera.instrument).toBe('eye');
    session.camera.instrument = 'portra400';
    holdEye(session, kept);
    expect(session.camera.instrument).toBe('eye');
    holdEye(session, { camera: { mode: 'fly' } });
    expect(session.camera.instrument).toBeUndefined();
    expect(readEye(JSON.stringify({ camera: { instrument: 7 } }))?.camera.instrument).toBeUndefined();
  });

  it('keeps the picture as it is when there is no instrument of that name', async () => {
    const { chosen, fitted, see } = page();
    see('signature');
    see('no-such-camera');
    await vi.waitFor(() => { expect(chosen.opening).toBe(false); }, 20_000);
    see('no-such-camera');
    expect(chosen.opening).toBe(false);
    expect(fitted).toHaveLength(1);
  }, 60_000);
});
