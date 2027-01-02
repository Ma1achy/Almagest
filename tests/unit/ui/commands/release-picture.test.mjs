import { expect, it } from 'vitest';
import { pictureMode } from '../../../../src/app/picture/mode';
import { pictureExact, pictureInstrument, pictureMode as light } from '../../../../src/engine/render/picture/mode';
import { releaseVisit } from '../../../../tools/cli/session/release.mjs';

it('opens the published picture in light with its look and only honours the camera views', () => {
  for (const query of ['', 'seed=11', 'save=4', 'view=bare', 'cells=gas']) {
    const { lightView } = pictureMode(new URLSearchParams(query), false);
    expect(lightView).toBeUndefined();
    expect(light(lightView)).toBe('light');
    expect(pictureInstrument(lightView)).toBeUndefined();
  }
  const exact = pictureMode(new URLSearchParams('view=light-picture/exact'), false);
  expect(pictureExact(exact.lightView)).toBe(true);
  const plain = pictureMode(new URLSearchParams('view=plain'), false);
  expect(light(plain.lightView)).toBe('light');
  expect(pictureInstrument(plain.lightView)).toBe('plain');
});

it('captures a release page without loading an agent entry point', async () => {
  let view = 'none', screen = 0, route;
  let frame = 1;
  const page = {
    evaluate: async (_, request) => {
      if (typeof request === 'string') {
        view = request;
        frame++;
        return { ok: true, value: { view } };
      }
      if (request) {
        route = request;
        frame++;
        return { ok: true, value: { address: request.address, moment: request.flags.at, clearanceM: 400 } };
      }
      return { build: 'published test', busy: false, pictureFrame: frame, settings: { view, widthPx: 960, heightPx: 600 } };
    },
    waitForFunction: async () => undefined,
    locator: name => {
      expect(name).toBe('canvas[aria-label="Universe"]');
      return { screenshot: async () => { screen++; return Buffer.from([1, 2, 3]); } };
    },
  };
  const run = releaseVisit(page, 1000);
  const capture = await run({ name: 'look', args: [], flags: {} });
  expect(capture.value).toEqual({ png: 'AQID', view: 'none', width: 960, height: 600 });
  await run({ name: 'view', args: ['light-picture/exact'], flags: {} });
  expect((await run({ name: 'look', args: [], flags: {} })).value.view).toBe('light-picture/exact');
  await run({ name: 'go', args: ['storm-day'], flags: { within: '25' } });
  expect(route).toEqual({ address: '10/273/448/247/0>11/-1/11/-3/4>A1', withinS: 25, arrive: false,
    flags: { at: '43200', lens: '42.68', height: '400', aim: '58,16', spot: '-36.2229,-109.2451' },
    shot: { name: 'storm-day', seed: 1, settings: {} } });
  expect(view).toBe('light-picture/exact');
  expect((await run({ name: 'look', args: ['ridge-fog'], flags: { within: '30', view: 'light-picture/plain' } })).value.view)
    .toBe('light-picture/plain');
  expect(route.flags.at).toBe('43200');
  expect(screen).toBe(3);
});
