import { expect, it } from 'vitest';
import { positionAt, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { EyeLeaps, snapshotCamera } from '../../../../../../src/engine/render/picture/reproject';
import { SkyPassage, type SkyMoment } from '../../../../../../src/engine/render/volume/kept-sky/passage';

const OUTSIDE: SkyMoment = { inSystem: false, leaps: false, galaxyShown: true, program: false, whole: false }, INSIDE: SkyMoment = { ...OUTSIDE, inSystem: true, galaxyShown: false };
const walk = (moments: readonly SkyMoment[]) => { const passage = new SkyPassage(); return moments.map(moment => passage.next(moment)); };

it('is dark where it opens inside a system, then reads the sky as its tiles come, and never marches', () => {
  expect(walk([{ ...INSIDE, leaps: true }, INSIDE, { ...INSIDE, program: true }, { ...INSIDE, program: true, whole: true }])).toEqual(['dark', 'dark', 'sky', 'sky']);
});
it('keeps the galaxy in every picture of an eye that flies in, whichever of the program and the tiles comes first', () => {
  const flown = (between: Partial<SkyMoment>) => walk([{ ...OUTSIDE, leaps: true }, OUTSIDE, INSIDE, { ...INSIDE, ...between }, { ...INSIDE, program: true, whole: true }]);
  for (const between of [{ program: true }, { whole: true }, {}]) expect(flown(between)).toEqual(['live', 'live', 'live', 'live', 'sky']);
  expect(walk([{ ...OUTSIDE, leaps: true }, { ...OUTSIDE, program: true }, { ...INSIDE, program: true, whole: true }]), 'in the usual case nothing is marched inside').toEqual(['live', 'live', 'sky']);
});
it('takes a jump into a system as an opening there, and a jump on inside it too', () => {
  expect(walk([OUTSIDE, { ...INSIDE, leaps: true }, INSIDE])).toEqual(['live', 'dark', 'dark']);
  expect(walk([OUTSIDE, { ...INSIDE, leaps: true, program: true }])).toEqual(['live', 'sky']);
});
it('goes on reading when tiles are made anew, and marches again outside without a picture that lacks the galaxy', () => {
  const on = { ...INSIDE, program: true, whole: true };
  expect(walk([OUTSIDE, on, { ...on, whole: false }, { ...OUTSIDE, galaxyShown: false }, INSIDE])).toEqual(['live', 'sky', 'sky', 'live', 'live']);
});
it('tells a flight from a jump by the way of the frame before', () => {
  const frame = universeFrame(), frames = { scene: frame, known: [frame] }, leaps = new EyeLeaps();
  const at = (x: number) => snapshotCamera({ ...defaultCamera(64, 36), mode: 'fly' as const, flyPos: [x, 0, 0], place: { at: positionAt(frame, [x, 0, 0]), flyPos: [x, 0, 0] } }, frames);
  expect([100, 100.1, 100.3, 100.9, 160].map(x => leaps.see(at(x), frames))).toEqual([true, false, false, false, false]);
  expect([160, 9000, 9001].map(x => leaps.see(at(x), frames))).toEqual([false, true, false]);
});
