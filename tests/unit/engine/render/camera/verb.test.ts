import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { cameraFocalPx, defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { shutter } from '../../../../../src/engine/render/camera/meter/exposure';
import plug from '../../../../../src/engine/render/camera/plug';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../src/engine/run/config/physical-cameras.gen';
import type { Visit } from '../../../../../src/session/plug/contract';
import { NONE } from '../../../../../src/universe/common';

function open(mode: 'orbit' | 'fly') {
  const state = { ...defaultCamera(800, 600), mode };
  const visit: Visit = {
    camera: () => structuredClone(state), look: camera => Object.assign(state, camera),
    async go() { return succeeded(undefined); }, change: async () => succeeded(undefined), setMoment() {},
  };
  return { visit, ask: (args: string[]) => plug.verbs[0]!.answer({
    args, flags: {}, visit, seed: 1, how: NONE, address: null, moment: 0n,
    take: async face => failed({ kind: 'not-in-yet', face, asker: 'camera' }),
  }) };
}

it.each(['orbit', 'fly'] as const)('uses the requested lens in %s projection and gives a reason for unavailable film capture', async mode => {
  const { visit, ask } = open(mode);
  const old = visit.camera();
  expect(await ask(['lens', '50', '24'])).toMatchObject({ ok: true, value: { focalPx: expect.any(Number) } });
  const normal = cameraFocalPx(visit.camera());
  expect(normal).toBeCloseTo(1250, 9);
  expect(await ask(['lens', '200', '24'])).toMatchObject({ ok: true });
  expect(cameraFocalPx(visit.camera()) / normal).toBeCloseTo(4, 9);
  expect(visit.camera()).toMatchObject({ mode, flyPos: old.flyPos, flyQuat: old.flyQuat });
  const before = visit.camera();
  expect(await ask(['film'])).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(await ask(['portra400'])).toMatchObject({ ok: true, value: { instrument: 'portra400' } });
  expect(visit.camera().instrument).toBe('portra400');
  expect(await ask(['no-such-camera'])).toMatchObject({ ok: false, error: { kind: 'usage' } });
  visit.look({ ...visit.camera(), instrument: before.instrument });
  expect(await ask(['lens', '-200', '24'])).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(visit.camera()).toEqual(before);
});

it('reads the physical shutter timing and keeps rendering availability explicit', async () => {
  const { ask } = open('fly');
  expect(await ask(['exposure', 'hst_acs', '30'])).toMatchObject({ ok: true, value: {
    device: 'hst_acs', requestedS: 30, shutterS: shutter(PHYSICAL_CAMERA_PRESETS.hst_acs, 30), missing: expect.arrayContaining(['Rendered exposure']),
  } });
});
