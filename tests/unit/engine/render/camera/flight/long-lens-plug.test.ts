import { describe, expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import { defaultCamera, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import longLensPlug from '../../../../../../src/engine/render/camera/flight/plug';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import type { Eye } from '../../../../../../src/engine/render/level/world';
import { DEBUG } from '../../../../../../src/engine/run/config/debug-overlay';
import galaxy from '../../../../../../src/makers/cosmos/galaxy/laws/plug';
import stars from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import ages from '../../../../../../src/session/ages/plug';
import type { Visit } from '../../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { plugFaults } from '../../../../../../src/session/plug/register';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';
import { NONE } from '../../../../../../src/universe/common';

const GALAXY = '10/273/448/247/0';
const SEED = 1;
const MOMENT = 0n;

function makeVisit(initial: CameraState) {
  const state = structuredClone(initial);
  const visit: Visit = {
    camera: () => structuredClone(state),
    look: next => Object.assign(state, next),
    setMoment() {},
    go: async () => succeeded(undefined),
    change: async () => succeeded(undefined),
  };
  return { visit, state };
}

describe('Long-lens plug, verb, field, doctor and overlay', () => {
  it('registers cleanly with sound plug metadata and glass cause setting', () => {
    expect(plugFaults([longLensPlug, ages, galaxy, stars])).toEqual([]);
    expect(longLensPlug.id).toBe('long-lens');
    expect(longLensPlug.reads).toEqual(['ages', 'star-tree']);
    expect(longLensPlug.causes.glass.usual).toBe(1);
  });

  it('answers read, zoom, glass, pan, lock, cone and why through the verb with named Results', async () => {
    const take = facesFor([longLensPlug, ages, galaxy, stars], { seed: SEED, how: NONE })(longLensPlug);
    const verb = longLensPlug.verbs[0]!;
    const { visit } = makeVisit({ ...defaultCamera(1600, 1600), mode: 'fly', flyPos: [0, 0, 0], fovYDeg: 60 });

    const run = (args: string[], flags: Record<string, string> = {}, withVisit = true) => verb.answer({
      args,
      flags,
      seed: SEED,
      how: NONE,
      moment: MOMENT,
      address: GALAXY,
      take,
      ...(withVisit && { visit }),
    });

    const read0 = await run(['read']);
    expect(read0.ok).toBe(true);
    if (read0.ok) expect(read0.value).toMatchObject({ locked: false, fieldDeg: expect.any(Number) });

    const zoom0 = await run(['zoom', '100']);
    expect(zoom0.ok).toBe(true);
    if (zoom0.ok && read0.ok) {
      expect((zoom0.value as { focalPx: number }).focalPx / (read0.value as { focalPx: number }).focalPx).toBeCloseTo(100, 6);
    }

    const glass0 = await run(['glass', 'array', '150000']);
    expect(glass0.ok).toBe(true);
    if (glass0.ok) expect(glass0.value).toMatchObject({ preset: 'array', apertureM: 150_000 });

    const panUnlocked = await run(['pan', '5', '-3']);
    expect(panUnlocked.ok).toBe(false);
    if (!panUnlocked.ok) expect(panUnlocked.error.kind).toBe('usage');

    const treeFace = await take('star-tree');
    expect(treeFace.ok).toBe(true);
    if (!treeFace.ok) return;
    const tree = await treeFace.value.of({ address: GALAXY, moment: MOMENT });
    expect(tree.ok).toBe(true);
    if (!tree.ok) return;
    const star = tree.value.near([-8000, 0, 0], 200, 5)[0]!;

    const locked = await run(['lock', star.address], { from: '-8010,0,0', field: '1e-12', 'light-time': 'true' });
    expect(locked.ok).toBe(true);
    if (locked.ok) {
      expect((locked.value as { f32ErrorPx: number }).f32ErrorPx).toBeLessThan(0.001);
    }

    const panned = await run(['pan', '10', '-4']);
    expect(panned.ok).toBe(true);
    if (panned.ok) expect((panned.value as { locked: boolean }).locked).toBe(true);

    const whyRes = await run(['why', star.address, '1e-13'], { from: '-8300,0,0' }, false);
    expect(whyRes.ok).toBe(true);
    if (whyRes.ok) {
      const report = whyRes.value as { f32ErrorPx: number; distancePc: number; flareLoopApertureM: number };
      expect(report.f32ErrorPx).toBeLessThan(0.001);
      expect(report.distancePc).toBeGreaterThan(50);
      expect(report.flareLoopApertureM).toBeGreaterThan(1e5);
    }

    const coneRes = await run(['cone', GALAXY, '0.02'], { from: '-8000,0,0' }, false);
    expect(coneRes.ok).toBe(true);
    if (coneRes.ok) {
      const walk = coneRes.value as { cellsVisited: number; totalConeLightLsunR: number };
      expect(walk.cellsVisited).toBeGreaterThan(0);
      expect(walk.totalConeLightLsunR).toBeGreaterThan(0);
    }

    const missingFaceTake = facesFor([longLensPlug], { seed: SEED, how: NONE })(longLensPlug);
    const missing = await verb.answer({
      args: ['why', star.address], flags: {}, seed: SEED, how: NONE, moment: MOMENT, address: GALAXY, take: missingFaceTake,
    });
    expect(missing).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'star-tree' } });

    const fieldList = await longLensPlug.fields.open();
    expect(fieldList[0]!.id).toBe('star.neededApertureM');
    const sampler = await fieldList[0]!.from({ address: star.address, moment: MOMENT }, take);
    expect(sampler.ok).toBe(true);
    if (sampler.ok) expect(sampler.value()).toBeGreaterThan(1e3);

    const doctorOk = await longLensPlug.doctor({ seed: SEED, address: star.address, moment: MOMENT, how: NONE }, take);
    expect(doctorOk?.state).toBe('healthy');
    expect(doctorOk?.says).toContain('Target steady');

    const doctorLate = await longLensPlug.doctor({ seed: SEED, address: star.address, moment: MOMENT, how: NONE }, missingFaceTake);
    expect(doctorLate?.state).toBe('late');
  });

  it('activates the stretches overlay only when requested and draws reticle and stretch bar', async () => {
    const world = await longLensPlug.world.open();
    const cam = { ...defaultCamera(800, 600), mode: 'fly' as const, flyPos: [0, 0, 0] as [number, number, number] };
    const frames = flightFrames(4.73);
    const offLevels = world.levels({
      request: { address: GALAXY, time: MOMENT, camera: cam, frames, viewChanged: true, debug: { ...DEBUG } },
      camera: cam,
      bodies: null,
    });
    expect(Object.keys(offLevels)).toEqual([]);

    const onLevels = world.levels({
      request: { address: GALAXY, time: MOMENT, camera: cam, frames, viewChanged: true, debug: { ...DEBUG, system: 'long-lens/stretches' } },
      camera: cam,
      bodies: null,
    });
    expect(Object.keys(onLevels)).toEqual(['long-lens/stretches']);

    const level = onLevels['long-lens/stretches']!;
    const eye: Eye = {
      address: GALAXY, time: MOMENT, camera: cam, frames,
      at: { frame: frames.scene, cell: [0, 0, 0], offset: [0, 0, 0] },
      sceneOffset: [0, 0, 0], focalPx: 800,
    };
    const items = [...level.here({ address: GALAXY }, eye)];
    expect(items.length).toBe(1);
    const out = new FlatScene();
    level.flat(items[0]!, eye, out, 1, 0);
    expect(out.lines.count).toBeGreaterThanOrEqual(10);
    expect(out.marks.count).toBeGreaterThanOrEqual(2);
    expect(failed({ kind: 'test' }).ok).toBe(false);
  });
});
