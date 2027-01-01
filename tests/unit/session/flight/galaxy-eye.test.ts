import { valueOf } from '../../names/value';
import { recovery } from '../../../../src/app/storage/recovery';
import { expect, it, vi } from 'vitest';
import { eyeOf, holdEye, readEye } from '../../../../src/app/flight/eye';
import { BareSteer } from '../../../../src/app/flight/steer';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { zoomOrbitAtScreenPoint } from '../../../../src/engine/render/camera/flight/steering';
import { BareSession } from '../../../../src/session/index';
import { openAddress } from '../../../../src/session/workers/address';
import { STILL } from '../../../../src/ui/controls/pilot';

const destination = { at: null, seed: 1 };
const page = () => new BareSession({} as HTMLCanvasElement, destination, () => {}, recovery(undefined));
const star = { seed: 101, mass: 1, age: 4.6, metals: 0, at: [.1, .2, .3] as [number, number, number], star: true };

it('opens close enough that the disc fills the picture, with an ordinary lens that the first wheel step keeps', () => {
  const { camera } = page();
  Object.assign(camera, { width: 1512, height: 945 });
  const distance = Math.hypot(...cameraEye(camera)), focal = cameraFocalPx(camera);
  expect(distance / 4.4).toBeGreaterThan(1);
  expect(distance / 4.4).toBeLessThan(1.5);
  expect(focal / distance).toBeCloseTo(36 * camera.height / 256 * 1.43);
  expect(360 / Math.PI * Math.atan(camera.height / (2 * focal))).toBeCloseTo(50);
  expect(camera.inclDeg).toBeCloseTo(38);
  zoomOrbitAtScreenPoint(camera, 1.01, camera.width / 2, camera.height / 2);
  expect(cameraFocalPx(camera)).toBeCloseTo(focal);
  expect(Math.hypot(...cameraEye(camera))).toBeCloseTo(distance / 1.01);
});

it('keeps the actual orbit distance and roll of an eye carried in a link or save', () => {
  const first = page(), next = page();
  Object.assign(first.camera, { orbitDistance: 7, zoom: 2, paDeg: 33, inclDeg: 26, panGal: [2, 0, 1] });
  holdEye(next, readEye(JSON.stringify(eyeOf(first)))!);
  expect(cameraEye(next.camera)).toEqual(cameraEye(first.camera));
  expect(cameraRotationMatrix(next.camera)).toEqual(cameraRotationMatrix(first.camera));
  expect(cameraFocalPx(next.camera)).toEqual(cameraFocalPx(first.camera));
});

it('keeps the scale and position of an older orbit link that only carried zoom', () => {
  const session = page();
  const old = { mode: 'orbit' as const, zoom: 1.3, azDeg: 22, inclDeg: 39, panGal: [1, 2, 3] as [number, number, number] };
  const expected = { ...defaultCamera(), ...old };
  holdEye(session, readEye(JSON.stringify({ camera: old }))!);
  expect(cameraEye(session.camera)).toEqual(cameraEye(expected));
  expect(cameraFocalPx(session.camera)).toBe(cameraFocalPx(expected));
});

it('a miss only says what happened, without opening a visit or clearing an exact position', async () => {
  const session = page(), { opened } = valueOf(await openAddress(destination));
  session.orbitIn({ frame: opened.frames.scene, params: opened.params }, false);
  Object.assign(session.hosts, { flat: { heldStars: () => [], inquire: async () => ({ ok: true, value: null }) } });
  const steer = new BareSteer(session);
  const visit = vi.spyOn(session, 'visit'), leave = vi.spyOn(session, 'leave');
  session.camera.place = { at: { frame: opened.frames.scene, cell: [0, 0, 0], offset: [1, 2, 3] }, flyPos: [1, 2, 3] };
  const before = structuredClone(session.camera);
  expect(await steer.pick(5, 5)).toBe(false);
  expect(steer.message).toBe('No star here');
  expect(session.camera).toEqual(before);
  expect(session.travel).toBeUndefined();
  expect(visit).not.toHaveBeenCalled();
  expect(leave).not.toHaveBeenCalled();
  expect(session.kept).toBeUndefined();
});

it('releasing system controls never writes the camera, even after a change of lens', async () => {
  const session = page(), { opened } = valueOf(await openAddress(destination));
  session.orbitIn({ frame: opened.frames.scene, params: opened.params }, false);
  const travel = await session.visit();
  travel.stars.open(star);
  travel.go('');
  session.camera.fovYDeg = 37;
  const before = structuredClone(session.camera);
  session.leave();
  expect(session.camera).toEqual(before);
});

it('the Galaxy button flies out even if the visit began inside the saved system', async () => {
  const session = page(), { opened } = valueOf(await openAddress(destination));
  session.orbitIn({ frame: opened.frames.scene, params: opened.params }, false);
  const { camera } = session;
  Object.assign(camera, { mode: 'fly', flyPos: [...star.at], fovYDeg: 37 });
  const travel = await session.visit();
  travel.stars.open(star);
  travel.go('');
  const steer = new BareSteer(session), focal = cameraFocalPx(camera);
  steer.leave();
  for (let i = 0; i < 17 * 120 && steer.flying; i++) steer.step(STILL, 1 / 120);
  expect(steer.flying).toBe(false);
  expect(session.travel).toBeUndefined();
  expect(steer.mode).toBe('orbit');
  expect(cameraFocalPx(camera)).toBeCloseTo(focal);
  expect(focal / Math.hypot(...cameraEye(camera))).toBeCloseTo(36 * camera.height / 256 * 1.43);
});
