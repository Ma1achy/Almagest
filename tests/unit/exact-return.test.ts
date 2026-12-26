import { expect, it } from 'vitest';
import { rig } from './interface/rig';
import { cameraPlace } from '../../src/core/camera';
import { fromSaved, readHash, placeHash, toSaved } from '../../src/names/place';
import { mark, read } from '../../src/names/picture';
import { decodeStateFromHash, embedViewportMetadata } from '../../src/engine/export';
import { readPlace } from '../../src/ui/album';
import { encodePng } from '../../src/names/picture/png';
import { steps, YEAR_S } from '../../src/universe/clock';

const far = -steps(1e9 * YEAR_S) + 197n;
const picture = (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) });

it('keeps the root cell, pose, lens, aim and moment across a link, undo, a saved place and PNG metadata', async () => {
  const { session: s, engine: e } = rig();
  e.setMode('fly'); e.setMoment(far);
  const c = s.camera, frame = s.flightFrames().scene.parent!;
  c.flyPos = [123.45678901234567, -1.2e-8, .37];
  c.place = { at: { frame, cell: [-91238, 1, 42], offset: [1e-16, -1234.987654321, .000005] }, flyPos: [...c.flyPos] };
  c.aim = [.12, 4.2e-9, -3]; c.flyBankRad = .415; c.digitalZoom = 2.315; c.fovYDeg = 5.678912345678901;
  c.flyQuat = [.1, .2, .3, Math.sqrt(.86)];
  const pose = () => {
    const p = cameraPlace(c, s.flightFrames());
    return structuredClone([p.frame.id, p.cell, p.offset, c.flyPos, c.flyQuat, c.aim, c.flyBankRad, c.fovYDeg, c.digitalZoom, s.clock.now, s.obs.bandWavelengthsUm]);
  };
  const was = pose(), saved = e.saved(), state = decodeStateFromHash(saved.hash)!;
  expect(state.camera.aim).toEqual(c.aim);
  const move = () => { e.setMoment(111n); c.aim = undefined; c.place = undefined; c.flyPos = [2, 2, 2]; };
  e.history.edit(move); expect(e.history.undo()).toBe(true); expect(pose()).toEqual(was);
  move(); expect(e.history.open(saved.hash)).toBe(true); expect(pose()).toEqual(was);
  move(); expect(e.restore(JSON.parse(JSON.stringify(saved)))).toBe(true); expect(pose()).toEqual(was);
  const file = await embedViewportMetadata(new Blob([new Uint8Array(await encodePng(picture(1, 1)))]), JSON.stringify({ place: saved }));
  move(); expect(e.restore((await readPlace(file))!)).toBe(true); expect(pose()).toEqual(was);
});

it('preserves ground offsets, walking and Unicode edits without recomputing the quaternion', () => {
  const { session: s, engine: e, run } = rig();
  e.loadScene('system:3');
  const planet = e.record!.bodies.find(b => b.kind === 'planet')!;
  e.setValue(e.valuesOf(planet.id)[0]!, 'Étoile 星');
  e.go(planet.id); run(20); e.land(); run(20);
  e.walking = true; e.setMoment(173n);
  const was = structuredClone(s.camera), saved = e.saved();
  e.loadScene('spiral'); expect(e.history.open(saved.hash)).toBe(true);
  expect(e.walking).toBe(true);
  expect(s.camera.flyQuat).toEqual(was.flyQuat);
  expect(s.camera.place?.at.offset).toEqual(was.place?.at.offset);
  expect(e.record!.bodies.find(b => b.id === planet.id)!.name).toBe('Étoile 星');
  expect(s.clock.now).toBe(173n);
  expect(e.restore({ ...saved, moment: String(1n << 95n) })).toBe(false);
  expect(s.clock.now).toBe(173n);
});

it('the shared place and the hidden transparency carry the full view with its settings', () => {
  const { session: s, engine: e } = rig();
  e.setMode('fly'); e.setMoment(123456789n); s.obs.displayGainMult = 2.456789012345678;
  s.camera.aim = [1.111111111111, 2, 3];
  const saved = e.saved(), record = fromSaved(saved, s.activeScenario.id)!;
  const hidden = read(mark(picture(1024, 1024), record))!;
  expect(hidden.from).toBe('transparency');
  for (const got of [hidden, readHash(placeHash(record))!]) {
    const restored = toSaved(got.record, decodeStateFromHash(saved.hash)!);
    expect(restored.hash === saved.hash).toBe(true);
    expect(restored.moment).toBe(saved.moment);
  }
});

it('a saved galaxy keeps its settings and every bit at both clock limits', () => {
  const { session: s, engine: e } = rig();
  for (const t of [-(1n << 95n), (1n << 95n) - 1n]) {
    e.setMoment(t);
    s.camera.panGal = [3.141592653589793, 1.2e-13, -2.718281828459045];
    s.camera.orbitDistance = 11.23456789012345;
    s.obs.displayGainMult = 1.2345678901234567;
    const at = e.saved(), r = fromSaved(at, s.activeScenario.id)!;
    const saved = toSaved(readHash(placeHash(r))!.record, decodeStateFromHash(at.hash)!);
    e.loadScene('antennae_merger'); e.setMoment(0n);
    expect(e.restore({ ...saved, name: at.name, when: at.when })).toBe(true);
    expect(s.clock.now).toBe(t);
    expect(s.obs.displayGainMult).toBe(1.2345678901234567);
    expect(s.camera.orbitDistance).toBe(11.23456789012345);
    expect(s.camera.panGal).toEqual([Math.PI, 1.2e-13, -Math.E]);
  }
});

it('retains the navigation lens behind the film gate', () => {
  const { session: s, engine: e } = rig();
  s.obs.filmDevice = 'portra'; s.obs.filmCrop = 2;
  s.camera.zoom = 4.567890123456789; s.camera.digitalZoom = 1.122334455667788;
  const before = structuredClone(s.camera), saved = e.saved();
  e.loadScene('antennae_merger');
  expect(e.restore(saved)).toBe(true);
  expect(s.obs.filmDevice).toBe('portra');
  expect(s.camera.zoom).toBe(before.zoom);
  expect(s.camera.digitalZoom).toBe(before.digitalZoom);
  expect(s.camera.deviceId).toBe(before.deviceId);
  expect(s.camera.focalLength_mm).toBe(before.focalLength_mm);
});
