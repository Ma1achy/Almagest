import { expect, it } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { LightPlace, snapshotCamera } from '../../../../../src/engine/render/picture/reproject';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';

const frames = flightFrames(1), eye = (x: number) => snapshotCamera({ ...defaultCamera(320, 240), mode: 'fly', flyPos: [x, -5.2, 4.2] }, frames);

it('holds the picture after a leap until light for the new place has come, also when an older answer comes first', () => {
  const place = new LightPlace();
  place.ask(eye(0)); place.answered();
  expect(place.isLeft(eye(0), frames)).toBe(false);
  place.ask(eye(0));
  expect(place.isLeft(eye(3), frames)).toBe(true);
  expect(place.isLeft(eye(3), frames)).toBe(true);
  place.answered();
  expect(place.isLeft(eye(3), frames)).toBe(true);
  place.ask(eye(3)); place.answered();
  expect(place.isLeft(eye(3), frames)).toBe(false);
});

it('never holds a flight that grows faster by a tenth a frame, with answers ten frames late', () => {
  const place = new LightPlace();
  place.ask(eye(0)); place.answered();
  let x = 0;
  for (let frame = 0, step = 1e-6; x < 50; frame++, step *= 1.1) {
    x += step;
    if (frame % 10 === 0) { place.answered(); place.ask(eye(x)); }
    expect(place.isLeft(eye(x), frames), String(x)).toBe(false);
  }
});
