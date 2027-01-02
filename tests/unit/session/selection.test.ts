import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../src/engine/render/camera/flight/state';
import { FlatFirstStars, FlatStars } from '../../../src/engine/render/debug-picture/points/stars';
import type { StarSelection } from '../../../src/engine/render/star-life/level';
import { DEBUG } from '../../../src/engine/run/config/debug-overlay';
import { STELLAR_POINT_FLOATS as stride } from '../../../src/makers/cosmos/galaxy/types';
import { BareSelection } from '../../../src/session/selection';
import { flightFrames } from '../../../src/universe/time/scene-frames';
import { openWeb } from '../engine/render/web/open';

const { galaxies } = vi.hoisted(() => ({ galaxies: [] as StarSelection['open'] }));
vi.mock(import('../../../src/session/levels'), () => ({
  worldLevels: (_, { selection }) => {
    selection.open.push(...galaxies);
    return { roots: [], spaces: [], levels: {} };
  },
}));

const frames = flightFrames(1);
const address = frames.scene.id;

function fixture() {
  const stars = Object.assign(Object.create(FlatStars.prototype) as FlatStars, {
    base: { baseStars: new Float32Array() }, data: {}, dynamic: new Float32Array(3 * stride).fill(7),
  });
  const addressed = {
    galaxy: { address }, radiusPx: 100, stars, stats: { dynamicPrimCount: 1, pointsChanged: true },
  } as StarSelection['open'][number];
  const wider = {
    galaxy: { address: 'neighbour' }, radiusPx: 200, stars: new FlatFirstStars(new Float32Array()),
  } as StarSelection['open'][number];
  galaxies.splice(0, galaxies.length, addressed, wider);
  const selection = new BareSelection(undefined, undefined, undefined, openWeb());
  const request = { camera: defaultCamera(800, 600), frames, address, time: 0n, debug: DEBUG };
  return { selection, request, addressed, wider, stars };
}

it('sends the addressed galaxy’s rows while a wider neighbour is still opening', () => {
  const { selection, request, stars } = fixture();
  const answer = selection.answer({ ...request, viewChanged: true });
  expect(answer.result.dynamic).toEqual(stars.dynamic.slice(0, stride));
  expect(answer.transfer).toContain(answer.result.dynamic!.buffer);
});

it('sends changed rows from the addressed galaxy when the worker wakes a still view', () => {
  const { selection, request, addressed, wider, stars } = fixture();
  wider.stats = addressed.stats;
  selection.answer({ ...request, viewChanged: true });
  addressed.stats = { ...addressed.stats!, dynamicPrimCount: 2, pointsChanged: true };
  const answer = selection.answer({ ...request, viewChanged: false, wake: true });
  expect(answer.result.dynamic).toEqual(stars.dynamic.slice(0, 2 * stride));
  addressed.stats.pointsChanged = false;
  expect(selection.answer({ ...request, viewChanged: false, wake: true }).result.dynamic).toBeUndefined();
});
