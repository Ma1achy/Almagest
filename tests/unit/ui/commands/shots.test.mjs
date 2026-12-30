import { expect, it } from 'vitest';
import { checkShots, shotFlight, shotNamed } from '../../../../tools/cli/session/shots.mjs';

it('dispatches recorded weather flights and reports underground and unresolved shots', async () => {
  const calls = [];
  let closed = 0;
  const result = await checkShots(['storm-day', 'ridge-fog', 'petrova-arc'], async flags => ({
    run(ask) {
      calls.push({ flags, ask });
      return { address: ask.args[0], moment: String(ask.flags.at), clearanceM: ask.flags.at === '67590' ? 400 : -1 };
    },
    close() { closed++; },
  }));
  expect(closed).toBe(1);
  expect(calls[0]).toMatchObject({ flags: { seed: '11' }, ask: { name: 'go', flags: { arrive: true, spot: '-30,9.966', height: '400', lens: '64', at: '67590' } } });
  expect(result.rows).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'storm-day', state: 'checked', clearanceM: 400 }),
    expect.objectContaining({ name: 'ridge-fog', state: 'failed', clearanceM: -1 }),
    expect.objectContaining({ name: 'petrova-arc', state: 'unresolved', reason: expect.any(String) }),
  ]));
  expect(result.failed).toBe(true);
  expect(shotFlight(shotNamed('storm-day'), '30')).toMatchObject({ flags: { within: '30' } });
});
