import { afterEach, expect, it, vi } from 'vitest';
import { addressedVisit } from '../../../../src/app/flight/addressed-visit';
import { howOf } from '../../../../src/app/settings';
import { succeeded } from '../../../../src/core/result';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { set } from '../../../../src/ui/agent/more.dev';
import { visitTools } from '../../../../src/ui/agent/visit-tools.dev';
import { goAddress } from '../../../../src/ui/flight/address';
import { pageVerb } from '../../../../src/ui/page/verbs.dev';
import { shotNamed, shotStart } from '../../../../tools/cli/session/shots.mjs';

vi.mock('../../../../src/ui/flight/address', () => ({ goAddress: vi.fn() }));
afterEach(() => vi.clearAllMocks());

const opened = (seed, change) => {
  const how = howOf(change || null);
  if (!how.ok) throw Error(how.error.why);
  return { camera: defaultCamera(), debug: {}, keeping: async () => undefined, faces: async () => undefined, obs: { universeSeed: Number(seed), ...how.value } };
};
const shots = ['petrova-arc', 'bone-town', 'merger-tails', 'portrait-spiral'].map(shotNamed);

it.each(shots)('goes to $name only in a page opened with its settings', async shot => {
  const { seed, change } = shotStart(shot), steer = { halt: vi.fn() };
  const words = `open --seed ${seed} --change ${change}`;
  goAddress.mockResolvedValue({ ok: true, value: { address: shot.address } });

  const other = opened(seed, ''), dev = visitTools(other, {}, async () => steer, vi.fn());
  await expect(dev.travel([shot.name], 30, false)).rejects.toThrow(words);
  const published = await addressedVisit(other, async () => steer).go({ address: shot.address, flags: {}, withinS: 30, arrive: true, shot });
  expect(published).toMatchObject({ ok: false, error: { kind: 'other-universe', message: expect.stringContaining(words) } });
  expect(goAddress).not.toHaveBeenCalled();
  const [path, value] = change.split('=');
  expect(() => set(other, steer, path, value)).toThrow(words);

  const own = opened(seed, change), told = { shot: { name: shot.name, seed: Number(seed), settings: shot.settings } };
  expect(await visitTools(own, {}, async () => steer, vi.fn()).travel([shot.name], 30, false)).toMatchObject({ ok: true, value: told });
  expect(await addressedVisit(own, async () => steer).go({ address: shot.address, flags: {}, withinS: 30, arrive: true, shot })).toMatchObject({ ok: true, value: told });
});

it('takes no picture under the name of a shot in another universe', async () => {
  const session = opened(1, 'imagined=1'), steer = async () => ({}), picture = vi.fn(async () => succeeded({ held: true }));
  goAddress.mockResolvedValue({ ok: true, value: {} });
  const tools = { ...visitTools(session, {}, steer, vi.fn()), picture };
  const look = name => pageVerb('look', { session, request: { visit: { tools } }, ask: { name: 'look', args: [name], flags: { arrive: true } }, waits: {}, host: { withinS: () => 30 }, steer });
  await expect(look('storm-day')).rejects.toThrow('storm-day has seed 1 and no settings, and this page has seed 1 and imagined=1');
  expect(picture).not.toHaveBeenCalled();
});

it('refuses a shot of another seed, and lets a shot without one pass', async () => {
  const visit = addressedVisit(opened(2, ''), async () => ({}));
  goAddress.mockResolvedValue({ ok: true, value: {} });
  const go = seed => visit.go({ address: 'x', flags: {}, withinS: 1, arrive: true, shot: { name: 'x', seed, settings: {} } });
  expect(await go(1)).toMatchObject({ ok: false, error: { message: expect.stringMatching(/open --seed 1$/) } });
  expect(await go(null)).toMatchObject({ ok: true, value: { shot: { seed: 2 } } });
});
