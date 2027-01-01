import { expect, it } from 'vitest';
import { causeOf, causesIn, machineAtStart, perDay } from './cause.mjs';

const own = ms => `a piece of work that cannot be cut took ${ms} ms of its own, limit 100; an empty submission takes 3 ms here`;
// Lines of the chip runs of 31 December 2026.
const told = [
  ['Compose light tiles', own(115), 'chip began 47650.6, ended 47766.0: 115.4 ms of 116.4 on the wall', 'work', 'held the chip for 115.4 ms'],
  ['render nothing', own(176), 'stamp missing (zero)', 'likely machine', 'draws and reckons nothing, yet took 176 ms'],
  ['copyTextureToBuffer', own(277), 'not stamped: a copy, or part of a pass with a clock of the page', 'likely machine', 'took 277 ms'],
  ['Things shade', 'a submission took 450 ms, waiting for others included; an empty one took 300 ms just after it, 3 ms as a rule, limit 400', '', 'machine', 'an empty piece beside it took 300 ms'],
  ['trace', 'took 150 ms', 'chip began 1.0, ended 4.0: 3.0 ms of 150.0 on the wall', 'machine', '3 ms on the chip and 150 on the wall'],
  ['Hole march', own(140), 'stamp missing (zero)', 'not known', 'has no clock of the chip'],
  ['copyBufferToBuffer', own(280) + "; the page's own thread was in one task for 282 of these 284 ms (FrameRequestCallback in , 128 ms)", 'not stamped: a copy', 'page', 'one task for 282 of them'],
  ['not known', 'the page crashed', '', 'lost', 'does not explain'],
];
it.each(told)('tells of %s, %s, whether it was dear work or a stall', (pass, why, chip, cause, says) => {
  expect(causeOf({ pass, why, chip })).toMatchObject({ cause, says: expect.stringContaining(says) });
});
it('adds how crowded the machine is and reads a log with each stop told once', () => {
  expect(causeOf({ pass: 'render nothing', why: own(176) }, { load: 39.2, cores: 11, freeShare: .04 }).says).toMatch(/The load is 39 on 11 cores, 4% of the memory is free$/);
  const line = `GPU STOP 2026-12-31T17:53:17.767Z bones almagest {"on":"chip","size":"960x600"}, render nothing: ${own(176)}; stamp missing (zero)`;
  expect(causesIn([line, line, 'other'].join('\n'))).toEqual([expect.objectContaining({ kind: 'STOP', pass: 'render nothing', cause: 'likely machine' })]);
});
it('adds the stops of a day up, with those that no clock of the chip could speak for', () => {
  const line = (kind, second, pass, chip) => `GPU ${kind} 2026-12-31T17:53:${second}.000Z bones almagest {"on":"chip"}, ${pass}: ${kind === 'STOP' ? own(176) + '; ' : ''}${chip}`;
  const log = [line('STOP', 10, 'copyBufferToBuffer', 'not stamped: a copy'), line('STOP', 20, 'Compose light tiles', 'chip began 1.0, ended 116.4: 115.4 ms of 116.4 on the wall'), line('STALL', 30, 'Compose light tiles', 'chip began 1.0, ended 4.0: 3.0 ms of 150.0 on the wall')].join('\n');
  expect(perDay(causesIn(log))).toEqual([{ day: '2026-12-31', stops: 2, work: 1, page: 0, stall: 1, other: 0, stopsWithoutClock: 1, stallsPassed: 1 }]);
  expect(machineAtStart()).toMatchObject({ load: expect.any(Number), cores: expect.any(Number) });
});
