import { expect, it } from 'vitest';
import { checkShots, shotFlight, shotList, shotNamed, shotStart } from '../../../../tools/cli/session/shots.mjs';
import { shotFlags } from '../../../../src/session/flight/shot-flags.dev.mjs';

it('dispatches recorded weather flights and reports underground and unresolved shots', async () => {
  const calls = [];
  let closed = 0;
  const result = await checkShots(['storm-day', 'ridge-fog', 'petrova-arc'], async flags => ({
    run(ask) {
      calls.push({ flags, ask });
      if (ask.name === 'frame') return { numbers: { patches: 2, things: 0 }, chosen: { ground: 2 }, late: 1, errors: [] };
      return { address: ask.args[0], moment: String(ask.flags.at), clearanceM: ask.flags.at === '67590' ? 400 : -1 };
    },
    close() { closed++; },
  }));
  expect(closed).toBe(1);
  expect(calls[0]).toMatchObject({ flags: { seed: '11' }, ask: { name: 'go', flags: { arrive: true, spot: '-30,9.966', height: '400', lens: '64', at: '67590' } } });
  expect(result.rows).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'storm-day', state: 'checked', clearanceM: 400, picture: { chosen: { ground: 2 }, patches: 2, things: 0, late: 1, errors: [] } }),
    expect.objectContaining({ name: 'ridge-fog', state: 'failed', clearanceM: -1 }),
    expect.objectContaining({ name: 'petrova-arc', state: 'unresolved', reason: expect.any(String) }),
  ]));
  expect(result.failed).toBe(true);
  expect(shotFlight(shotNamed('storm-day'), '30')).toMatchObject({ flags: { within: '30' } });
});

it('opens the Milky Way as the design of a galaxy of the catalogue, seen from a place within it', () => {
  const shot = shotNamed('milky-way-sun');
  expect(shotStart(shot)).toMatchObject({ seed: '1', change: 'galaxy-design.10/273/448/247/0=1' });
  expect(shotFlight(shot, '30')).toMatchObject({ name: 'go', args: ['10/273/448/247/0'], flags: { stand: '8.2,0,0.0208', lens: '40' } });
});

it('uses the light picture for photographs and only names an explicit view when the record asks for one', () => {
  expect(shotNamed('storm-day')).not.toHaveProperty('view');
  expect(shotNamed('water-column').view).toBe('clear/thickness');
  expect(shotList().every(shot => shot.view !== 'bare')).toBe(true);
});

it('flies the same recorded eye for a named visit and a capture, with explicit settings taking priority', () => {
  const shot = shotNamed('storm-day');
  expect(shotFlags(shot)).toEqual(shotFlight(shot).flags);
  const flags = shotFlags(shot, { ticks: '9', lens: '45' });
  expect(flags).not.toHaveProperty('at');
  expect(flags).toMatchObject({ ticks: '9', lens: '45', spot: '-30,9.966', aim: '0,16', height: '400' });
});
