import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { tileFrame } from '../../../../../src/engine/simulate/minds/living/ground';
import { happeningsOf, toldBefore, watchOver, type Watches } from '../../../../../src/engine/simulate/minds/living/told';
import type { Happenings } from '../../../../../src/makers/shared/happenings/gives';
import type { Happening } from '../../../../../src/makers/shared/happenings/record';
import { plugs } from '../../../../../src/session/plug/cards';
import { circleFrom } from '../../../../../src/session/plug/register';
import type { FaceName } from '../../../../../src/universe/address/faces';
import { steps, type Moment } from '../../../../../src/universe/time/clock';

const HOUR = steps(3600), R = 6e6, frame = tileFrame([1, 0, 0], R);
const one = (kind: string, from: number, to: number, strength = 30, aside = 0, reachM = 1e6): Happening => ({ id: `${kind}${from}`, kind, label: kind, start: BigInt(from) * HOUR, peak: BigInt(from) * HOUR, end: BigInt(to) * HOUR,
  strength, unit: 'm/s', onGround: [Math.cos(aside), Math.sin(aside), 0], reachM, why: 'test' });
const calendar = (all: readonly Happening[], asked: Moment[] = []) => async (moment: Moment) => {
  asked.push(moment);
  return succeeded({ kinds: ['storm', 'fire'], between: (_: unknown, kind: string) => succeeded({ happenings: all.filter(h => h.kind === kind && h.start <= moment && h.end > moment), tooMany: [] }) } as unknown as Happenings);
};
const watched = async (all: readonly Happening[], asked?: Moment[]) => {
  const watches: Watches = new Map(), done = await watchOver(calendar(all, asked), frame, R, 1000, { from: 6n * HOUR, to: 17n * HOUR }, watches);
  if (!done.ok) throw Error(done.error.kind);
  return happeningsOf(watches, 5n);
};

it('asks what was told before each watch and never at a moment inside it', async () => {
  const asked: Moment[] = [];
  await watched([], asked);
  expect(asked).toEqual([6n * HOUR - 1n, 12n * HOUR - 1n]);
  expect(asked).toEqual([toldBefore(1n), toldBefore(2n)]);
});

it('tells a herd of the gale over it and of a fire near it, in the days of the herd, and of no breeze and no far storm', async () => {
  const told = await watched([one('storm', 2, 20), one('storm', 3, 20, 9), one('storm', 4, 20, 30, 0.12), one('fire', 5, 9, 100, 1e-4, 300)]);
  const now = told.face.between(7n * HOUR, 8n * HOUR);
  expect(now.map(({ kind, start }) => [kind, start])).toEqual([['storm', 2n * HOUR + 5n], ['danger', 5n * HOUR + 5n]]);
  expect(now[1]!.placeM[0] ** 2 + now[1]!.placeM[1] ** 2).toBeCloseTo((R * Math.sin(1e-4)) ** 2, 0);
  expect(told.face.between(13n * HOUR, 14n * HOUR).map(({ kind }) => kind)).toEqual(['storm']);
  expect(told.fault).toBeUndefined();
  told.face.between(40n * HOUR, 41n * HOUR);
  expect(told.fault).toMatchObject({ kind: 'part-not-in-yet' });
  expect(await watchOver(async () => failed({ kind: 'part-not-in-yet', what: 'weather' }), frame, R, 1000, { from: 0n, to: 1n }, new Map())).toMatchObject({ ok: false });
});

it('finds no ring among the faces of all systems, and finds one as soon as happenings read minds', () => {
  const faces = plugs.flatMap(plug => Object.keys(plug.gives ?? {})) as FaceName[];
  expect(faces).toContain('happenings');
  for (const face of faces) expect(circleFrom(plugs, face), face).toBeUndefined();
  const ringed = plugs.map(plug => plug.gives?.happenings ? { ...plug, gives: { happenings: { ...plug.gives.happenings, from: [...plug.gives.happenings.from ?? [], 'minds' as const] } } } : plug);
  expect(circleFrom(ringed, 'minds')).toEqual(expect.arrayContaining(['minds', 'happenings']));
});
