import { expect, it } from 'vitest';
import { childFrame, PC_PER_KM, positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { viewAxes } from '../../../../../src/engine/render/camera/flight/view-axes';
import plug from '../../../../../src/kinds/land/weather/plug';
import type { VerbAsk, Visit } from '../../../../../src/session/plug/contract';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';

it('aims the visit through the rotating ground frame, at the requested height, and reports a failed flight', async () => {
  const galaxy = childFrame(universeFrame(), { id: '10/263/248/270/0', kind: 'galaxy', unitPc: 1000 });
  const address = galaxy.id + '>0/0/0/0/24222>C5';
  const ground = childFrame(galaxy, { id: 'world/C5/ground', kind: 'body', unitPc: PC_PER_KM / 1000,
    rotation: [0, 1, 0, -1, 0, 0, 0, 0, 1] });
  let camera = defaultCamera(), refuse = false;
  const visit = { camera: () => camera, look: (at: typeof camera) => { camera = at; },
    go: async (where: string) => { expect(where).toBe(address); return succeeded(undefined); },
    tools: { travel: async (args: string[]) => {
      if (refuse) throw Error('Cannot fly');
      camera.place = { at: positionAt(args.length > 1 ? ground : galaxy, [0, 0, 0]), flyPos: [0, 0, 0] };
      return succeeded(undefined);
    } } } as unknown as Visit;
  const take = async () => succeeded({ of: async () => succeeded({
    column: () => succeeded({ up: [1, 0, 0], surfaceM: 5000000, topM: 10000 }),
  }) });
  const ask = { take: take as unknown as VerbAsk['take'], seed: 11, how: NONE, address, moment: steps(48078),
    visit, args: [address, '0', '0'], flags: { height: '100000', distance: '32', within: '120' } };
  const verb = plug.verbs.find(v => v.name === 'cloud-view')!;
  expect(await verb.answer(ask)).toMatchObject({ ok: true, value: { looking: 'down' } });
  expect(camera.place?.at.offset).toEqual([5100000, 0, 0]);
  const back = () => viewAxes(camera, { scene: galaxy, known: [ground] }, ground)[2]![0];
  expect(back()).toBeCloseTo(1);
  ask.flags.height = '50';
  expect(await verb.answer(ask)).toMatchObject({ ok: true, value: { looking: 'up' } });
  expect(camera.place?.at.offset).toEqual([5000050, 0, 0]);
  expect(back()).toBeCloseTo(-1);
  const side = (aim: string) => verb.answer({ ...ask, flags: { ...ask.flags, aim } });
  expect(await side('90,0')).toMatchObject({ ok: true, value: { looking: { bearingDeg: 90, elevationDeg: 0 } } });
  const east = viewAxes(camera, { scene: galaxy, known: [ground] }, ground)[2]!;
  expect(east[1]).toBeCloseTo(-1);
  expect(east[0]).toBeCloseTo(0);
  expect(await side('0,-30')).toMatchObject({ ok: true });
  expect(back()).toBeCloseTo(0.5);
  for (const invalid of ['90,91', '0,', 'east', '0,1,2']) {
    expect(await side(invalid)).toMatchObject({ ok: false, error: { kind: 'usage' } });
    expect(back()).toBeCloseTo(0.5);
  }
  refuse = true;
  expect(await verb.answer(ask)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});
