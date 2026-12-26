import { describe, expect, it } from 'vitest';
import { displayGraph, linearGraph } from '../../../src/photometric/gpu/frame-graph';
import { viewport } from '../../../src/photometric/gpu/context';
import { bandRows, carefulSubmits, marchGroups, marchPlan, SUBMIT_BUDGET_MS } from '../../../src/photometric/gpu/submit-budget';
import { channelBand, CENTRE_UM, wavelengthLabel } from '../../../src/photometric/physics/spectrum/passband';
import { radiance } from '../../../src/photometric/body/planck';
import { cheapSweep, exactWithin, gravityRadius, Lenses, SHARE, sweep } from '../../../src/photometric/lens/bend';
import {
  aimCamera, cameraEye, cameraPlace, cameraRotationMatrix,
} from '../../../src/core/camera';
import {
  decodeStateFromHash, embedViewportMetadata, encodeStateToHash, parseGalaxyState, serializeGalaxyState, snapshotViewportState,
} from '../../../src/photometric/export';
import { readPlace as readPngPlace } from '../../../src/ui/album';
import { fromSaved, readPlace as readBinaryPlace, toSaved, writePlace } from '../../../src/names/place';
import { defaultSessionState } from '../../../src/session/renderer-session';
import { rayMissPx } from './aim';
import { rig } from '../interface/rig';

function minimalPng(): Blob {
  const pixel = atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=');
  return new Blob([Uint8Array.from(pixel, c => c.charCodeAt(0))], { type: 'image/png' });
}

describe('R7, R8 & R9: one pipeline/wavelengths/lensing, graceful degradation, and exact save/link/photo restore', () => {
  it('shares pass declarations across outputs and normalises bands including both spectral limits', () => {
    const shared = linearGraph.passes.filter(p => displayGraph.passes.includes(p));
    expect(shared.length).toBeGreaterThan(5);
    expect(displayGraph.passes.length).toBeGreaterThan(10);
    expect(linearGraph.passes.length).toBeGreaterThan(5);
    expect(displayGraph.passes.at(-1)!.name).toBe('compose-display');
    expect(linearGraph.passes.map(p => p.name)).toContain('compose-linear');
    expect(linearGraph.passes.at(-1)!.name).toBe('linear-readback');

    for (const um of [CENTRE_UM[0], 1e-6, 0.1216, 0.55, 2.2, 211061.14, CENTRE_UM[1]]) {
      const band = channelBand(um);
      expect(band.nu.length).toBe(49);
      expect(band.weight.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
      expect(wavelengthLabel(um).length).toBeGreaterThan(2);
    }
    expect(() => channelBand(CENTRE_UM[1] * 100)).toThrow(RangeError);

    expect(radiance(5772, 0.55)).toBeGreaterThan(radiance(5772, 10));
    expect(radiance(2.725, 1063)).toBeGreaterThan(0);
    expect(radiance(5772, 1e-4)).toBe(0);
  });

  it('hands over smoothly between weak-field and exact Schwarzschild geodesic lensing within 0.25 px and captures photon-sphere rays', () => {
    const solarMassKg = 1.98847e30;
    const holeKg = 4.3e6 * solarMassKg;
    const rg = gravityRadius(holeKg);
    const distM = 1e6 * rg;
    const pixelRad = 1e-5;
    const lenses = new Lenses([{ id: 'sgr-a', at: [0, 0, distM], kg: holeKg, metric: { kind: 'hole' } }], pixelRad);

    const bHandover = exactWithin(pixelRad);
    const rRg = distM / rg;
    const thetaHandover = bHandover / rRg;
    expect(Math.abs(sweep(rRg, thetaHandover)! - cheapSweep(rRg, thetaHandover)) / pixelRad).toBeCloseTo(SHARE, 2);

    const thetaIn = (bHandover * 0.99999) / rRg;
    const thetaOut = (bHandover * 1.00001) / rRg;
    const inside = lenses.bend([Math.sin(thetaIn), 0, Math.cos(thetaIn)]);
    const outside = lenses.bend([Math.sin(thetaOut), 0, Math.cos(thetaOut)]);
    expect(inside.by).toBe('exact');
    expect(outside.by).toBe('cheap');
    const stepAngle = Math.hypot(
      inside.to![0] - outside.to![0],
      inside.to![1] - outside.to![1],
      inside.to![2] - outside.to![2],
    );
    expect(stepAngle / pixelRad).toBeLessThan(SHARE + 0.02);

    const thetaCapture = (2.5 * rg) / distM;
    expect(lenses.bend([Math.sin(thetaCapture), 0, Math.cos(thetaCapture)])).toEqual({ to: null, gain: 0, by: 'exact' });

    const imgs = lenses.images([1e-6 * distM, 0, 2 * distM]);
    expect(imgs.length).toBeGreaterThanOrEqual(2);
    expect(imgs[0]!.gain).toBeGreaterThan(1);
  });

  it('scales render resolution and GPU command-buffer slices down cleanly for weaker or recovering devices', () => {
    const weakLimits = {
      maxTextureDimension2D: 2048,
      maxBufferSize: 32 << 20,
      maxStorageBufferBindingSize: 16 << 20,
    } as GPUSupportedLimits;

    const tier0 = viewport(3840, 2160, weakLimits, 0);
    const tier2 = viewport(3840, 2160, weakLimits, 2);
    expect(tier0.width).toBeLessThanOrEqual(2048);
    expect(tier2.width * tier2.height).toBeLessThan(tier0.width * tier0.height);
    expect(tier2.width).toBeGreaterThanOrEqual(64);
    expect(tier2.height).toBeGreaterThanOrEqual(64);

    try {
      carefulSubmits(false);
      expect(SUBMIT_BUDGET_MS).toBe(120);
      const normalPlan = marchPlan(240);
      expect(normalPlan).toEqual({ perSubmit: 1, bands: 2 });

      carefulSubmits(true);
      expect(SUBMIT_BUDGET_MS).toBe(40);
      const carefulPlan = marchPlan(240);
      expect(carefulPlan).toEqual({ perSubmit: 1, bands: 6 });
      expect(marchGroups(0, 1, carefulPlan)).toHaveLength(6);
      expect(bandRows(1080, carefulPlan.bands) % 2).toBe(0);
    } finally {
      carefulSubmits(false);
    }
  });

  it('keeps a galaxy clock through a link and an undo outside any star system', () => {
    const r = rig(800, 500, 'spiral');
    const then = -(1n << 94n) + 1n;
    r.engine.setMoment(then);
    const hash = r.engine.history.hash();
    r.engine.setMoment(7n);
    expect(r.engine.history.open(hash)).toBe(true);
    expect(r.session.clock.now).toBe(then);
    expect(r.engine.history.undo()).toBe(true);
    expect(r.session.clock.now).toBe(7n);
  });

  it('refuses an out-of-range moment before changing the current view or undo history', () => {
    const r = rig(800, 500, 'spiral');
    const saved = r.engine.saved();
    r.engine.setMoment(17n);
    const start = r.engine.history.steps;
    for (const moment of [String(1n << 95n), String(-(1n << 95n) - 1n), 'wrong']) {
      const hash = saved.hash.split('&at=')[0] + '&at=' + btoa(JSON.stringify({ moment }));
      expect(r.engine.history.open(hash)).toBe(false);
      expect(r.engine.restore({ ...saved, moment })).toBe(false);
      expect(r.session.clock.now).toBe(17n);
      expect(r.engine.history.steps).toBe(start);
    }
  });

  it('reads only a recognised place suffix and rejects a malformed target', () => {
    const state = { ...defaultSessionState(640, 400, 'spiral'), version: 'galaxy-jepa-s0-v5' as const };
    const hash = encodeStateToHash(state);
    expect(decodeStateFromHash(hash + '&at=e30')?.params.seed).toBe(state.params.seed);
    expect(decodeStateFromHash(hash + '&garbage')).toBeNull();
    expect(fromSaved({ hash: hash + '&garbage', moment: '0' }, 'spiral')).toBeNull();
    const saved = JSON.parse(serializeGalaxyState(state));
    saved.camera.navigation.aim = [0, 'bad', 1];
    expect(parseGalaxyState(JSON.stringify(saved)).camera.aim).toBeUndefined();
  });

  it('keeps an edited planet name outside Latin-1 when a different session opens the link', () => {
    const r = rig();
    r.engine.loadScene('system:3');
    const planet = r.engine.record!.bodies.find(b => b.kind === 'planet')!;
    const field = r.engine.valuesOf(planet.id).find(v => v.path.endsWith('.name'))!;
    const name = 'Lúa 月 🌒';
    r.engine.setValue(field, name);
    expect(r.engine.record!.bodies.find(b => b.id === planet.id)!.name).toBe(name);
    const hash = r.engine.history.hash();
    const other = rig();
    expect(other.engine.history.open(hash)).toBe(true);
    expect(other.engine.record!.bodies.find(b => b.id === planet.id)!.name).toBe(name);
  });

  it('restores walking mode, rotating ground position, and 96-bit clock from links, PNG metadata and undo', async () => {
    const r = rig(800, 500, 'spiral');
    r.m.attach(r.engine);
    r.engine.loadScene('two-suns');
    r.engine.setMoment(1234567890123456789n);
    r.engine.land();
    for (let n = 0; n < 40 && r.engine.trip; n++) r.run(0.5);
    r.engine.look(45, -10);
    r.run(0.5);

    expect(r.engine.mode).toBe('walk');
    const beforePlace = cameraPlace(r.session.camera, r.session.flightFrames());
    const beforeEye = [...cameraEye(r.session.camera)];
    const beforeRows = [...cameraRotationMatrix(r.session.camera)];
    const linkHash = r.engine.history.hash();
    const saved = r.engine.saved();
    const png = await embedViewportMetadata(minimalPng(), JSON.stringify({ place: saved }));
    expect(linkHash).toContain('&at=');

    r.engine.surprise();
    expect(r.engine.system).toBeNull();
    expect(r.engine.mode).not.toBe('walk');
    expect(r.engine.history.undo()).toBe(true);
    expect(r.engine.mode).toBe('walk');
    expect(r.session.clock.now).toBe(1234567890123456789n);

    const fresh = rig(800, 500, 'antennae_merger');
    fresh.m.attach(fresh.engine);
    expect(fresh.engine.history.open(linkHash)).toBe(true);
    expect(fresh.engine.mode).toBe('walk');
    expect(fresh.session.clock.now).toBe(1234567890123456789n);
    const freshPlace = cameraPlace(fresh.session.camera, fresh.session.flightFrames());
    expect(freshPlace.frame.id).toBe(beforePlace.frame.id);
    freshPlace.offset.forEach((v, i) => expect(v).toBeCloseTo(beforePlace.offset[i]!, 8));
    cameraEye(fresh.session.camera).forEach((v, i) => expect(v).toBeCloseTo(beforeEye[i]!, 8));
    cameraRotationMatrix(fresh.session.camera).forEach((v, i) => expect(v).toBeCloseTo(beforeRows[i]!, 8));

    const album = rig(800, 500, 'spiral');
    album.m.attach(album.engine);
    expect(album.engine.restore((await readPngPlace(png))!)).toBe(true);
    expect(album.engine.mode).toBe('walk');
    expect(album.session.clock.now).toBe(1234567890123456789n);
    expect(album.session.camera.place?.at.offset).toEqual(beforePlace.offset);
    const decodedScene = decodeStateFromHash(linkHash);
    expect(decodedScene).not.toBeNull();
    expect(decodedScene!.params.seed).toBe(fresh.session.params.seed);
  });

  it('preserves target-locked CameraState.aim through JSON saves, URL hashes, and PNG iTXt photographs down to 1e-12 rad', async () => {
    const state = { ...defaultSessionState(1600, 1600, 'spiral'), version: 'galaxy-jepa-s0-v5' as const };
    const target: [number, number, number] = [0.23456789012345, -0.34567890123456, 0.01234567890123];
    state.camera.mode = 'fly';
    state.camera.flyPos = [-1.7331, 0.0412, 0.0043];
    state.camera.fovYDeg = 1e-12 * 180 / Math.PI;
    aimCamera(state.camera, target);
    expect(state.camera.aim).toEqual(target);

    const f32MissPx = (c: typeof state.camera) => rayMissPx(c, target, 533.5, -277.5);
    const snapshot = snapshotViewportState(state, null);
    expect(snapshot.scene.camera.navigation).toHaveProperty('aim', target);
    const fromJson = parseGalaxyState(serializeGalaxyState(state));
    expect(fromJson.camera.aim).toEqual(target);
    expect(f32MissPx(fromJson.camera)).toBeLessThan(0.01);

    for (const graph of [false, true]) {
      const fromHash = decodeStateFromHash(encodeStateToHash(state, graph))!;
      expect(fromHash.camera.aim).toEqual(target);
      expect(f32MissPx(fromHash.camera)).toBeLessThan(0.01);
    }

    const hash = encodeStateToHash(state, true);
    const savedPlace = { hash, moment: '9876543210987654321', name: 'Narrow lock', when: 0 };
    const pngWithPlace = await embedViewportMetadata(minimalPng(), JSON.stringify({ place: savedPlace }));
    const extracted = await readPngPlace(pngWithPlace);
    expect(extracted).toMatchObject({ hash, moment: '9876543210987654321', name: 'Narrow lock' });
    const fromPngCam = decodeStateFromHash(extracted!.hash)!.camera;
    expect(fromPngCam.aim).toEqual(target);
    expect(f32MissPx(fromPngCam)).toBeLessThan(0.01);

    const record = fromSaved(savedPlace, 'spiral')!;
    const unpacked = readBinaryPlace(writePlace(record, 'whole'))!;
    expect(unpacked.missing).toEqual([]);
    expect(unpacked.record.moment).toBe(9876543210987654321n);
    const backSaved = toSaved(unpacked.record, state);
    expect(decodeStateFromHash(backSaved.hash)!.camera.aim).toEqual(target);
  });
});
