import { expect, it, vi } from 'vitest';
import { BareCourse } from '../../../../src/app/flight/course';
import type { BareTravel } from '../../../../src/session/flight/travel';
import type { Pose } from '../../../../src/ui/flight/travel';

it('puts the eye at the exact endpoint without advancing any animated frames', () => {
  const to: Pose = { at: [20, 30, 40], rows: [[1,0,0],[0,1,0],[0,0,1]] };
  const put = vi.fn();
  const travel = { camera: { mode: 'fly' }, put, place: () => ({ at: [1e18,0,0], rows: to.rows.flat() }) } as unknown as BareTravel;
  const course = new BareCourse(travel, to, [0,0,0], 1);
  expect(course.seconds).toBeGreaterThan(0);
  course.finish();
  expect(put).toHaveBeenCalledExactlyOnceWith({ at: to.at, rows: to.rows.flat() }, undefined);
});

it('lands without a turn when the height is already there and reports the skipped flight duration', async () => {
  const { goToPlace } = await import('../../../../src/ui/flight/moves.dev');
  const turn = vi.fn();
  const steer = { walking: false, land: () => true, finishLandingLeg() { this.walking = true; return 7; } };
  const { defaultCamera } = await import('../../../../src/engine/render/camera/flight/state');
  const session = { camera: defaultCamera(320, 240) };
  const result = await goToPlace(session as unknown as Parameters<typeof goToPlace>[0], steer as unknown as Parameters<typeof goToPlace>[1],
    { turn } as unknown as Parameters<typeof goToPlace>[2], ['land'], 1, false);
  expect(turn).not.toHaveBeenCalled();
  expect(result).toMatchObject({ plannedS: 7, after: { walking: true } });
});

it('keeps landing pop measurements in the live visit', async () => {
  const { verbNamed } = await import('../../../../src/session/plug/register');
  const card = verbNamed('pops')!.card;
  expect(card.liveActions).toContain('landing');
  const landings = [{ heightMoves: 5, largestPx: 6 }];
  const live = { inquire: async () => ({ ok: true, value: { landings } }), turn: async () => {} };
  const answer = await card.answer({ args: ['landing'], live } as unknown as Parameters<typeof card.answer>[0]);
  expect(answer).toMatchObject({ ok: true, value: { landings } });
});
