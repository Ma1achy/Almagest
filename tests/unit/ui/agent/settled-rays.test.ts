import { expect, it } from 'vitest';
import type { BareSession } from '../../../../src/session/index';
import { countedFrom, lateness } from '../../../../src/ui/agent/settled';

const page = (over: { rounds: number; late?: string[]; choosing?: boolean; adapting?: boolean }) => ({
  gpu: { faults: {} }, changed: true, uncapped: false,
  flat: { answer: { reading: { late: over.late ?? [] } }, waiting: true, choosing: !!over.choosing, adapting: !!over.adapting, numbers: { late: 1, lightRounds: over.rounds } },
}) as unknown as BareSession;
const done = (session: BareSession, rays?: number) => { const { busy, late } = lateness(session, rays); return !busy && !late.length; };

it('takes a picture after the rays asked for, though its light goes on in every frame', () => {
  expect(done(page({ rounds: 0 }), 1)).toBe(false);
  expect(done(page({ rounds: 1 }), 1)).toBe(true);
  expect(done(page({ rounds: 1 }), 4)).toBe(false);
  expect(done(page({ rounds: 9 }))).toBe(false);
});

it('waits for matter, for choices and for the film whatever rays there are', () => {
  expect(done(page({ rounds: 9, late: ['10'] }), 1)).toBe(false);
  expect(done(page({ rounds: 9, choosing: true }), 1)).toBe(false);
  expect(done(page({ rounds: 9, adapting: true }), 1)).toBe(false);
});

it('counts no ray that went through the coarser maps of matter still on its way', () => {
  const at = (rounds: number, late: string[] = [], sent = 1) => { const p = page({ rounds, late }); Object.assign(p.flat!.numbers, { lightRaysSent: sent }); return p; };
  expect(countedFrom(at(0, ['10'], 0), 0)).toBe(0);
  const since = countedFrom(at(2, ['10']), 0);
  expect(since).toBe(3);
  expect(countedFrom(at(2), since)).toBe(3);
  const taken = (rounds: number) => !lateness(at(rounds), 1, countedFrom(at(rounds), since)).busy;
  expect([2, 3, 4].map(taken)).toEqual([false, false, true]);
  expect(countedFrom(at(0), since)).toBe(0);
});
