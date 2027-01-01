import { afterEach, expect, it, vi } from 'vitest';
import { releaseVisit } from '../../../../tools/cli/session/release.mjs';
import { shotList } from '../../../../tools/cli/session/shots.mjs';
import { shotFlags } from '../../../../src/session/flight/shot-flags.dev.mjs';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { visitTools } from '../../../../src/ui/agent/visit-tools.dev';
import { goAddress } from '../../../../src/ui/flight/address';
import { howOf } from '../../../../src/app/settings';

vi.mock('../../../../src/ui/flight/address', () => ({ goAddress: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

const addressed = shotList().filter(shot => shot.address);
function universeOf({ name, seed, settings }) {
  const how = howOf(Object.entries(settings).map(([key, value]) => key + '=' + value).join(','));
  expect(how.ok, name).toBe(true);
  return { ...seed !== null && { universeSeed: seed }, ...how.value };
}

it('routes every addressed shot through the development page without asking for a view', async () => {
  const session = { camera: defaultCamera(), debug: {} }, steer = {};
  const show = vi.fn();
  const visit = visitTools(session, {}, async () => steer, show);
  for (const shot of addressed) {
    session.obs = universeOf(shot);
    goAddress.mockResolvedValueOnce({ ok: true, value: { address: shot.address } });
    expect(await visit.travel([shot.name], 30, false), shot.name).toMatchObject({
      ok: true, value: { address: shot.address },
    });
    expect(goAddress, shot.name).toHaveBeenLastCalledWith(session, steer, {}, shot.address, shotFlags(shot), 30, false);
  }
  expect(show).not.toHaveBeenCalled();
  expect(session.debug.system).toBeUndefined();
});

it('routes every addressed shot through the release page without asking for a view', async () => {
  const show = vi.fn(), go = vi.fn(route => ({ ok: true, value: { address: route.address } }));
  vi.stubGlobal('almagestVisit', { view: show, go });
  vi.stubGlobal('almagestPlace', () => ({ pictureFrame: 1, settings: { view: 'none' } }));
  const page = { evaluate: async (read, arg) => read(arg), waitForFunction: async (ready, arg) => expect(ready(arg)).toBe(true) };
  const visit = releaseVisit(page, 30_000);
  for (const shot of addressed) {
    expect(await visit({ name: 'go', args: [shot.name], flags: { arrive: true } }), shot.name)
      .toMatchObject({ value: { address: shot.address }, at: { settings: { view: 'none' } } });
    expect(go, shot.name).toHaveBeenLastCalledWith({ address: shot.address, flags: shotFlags(shot), withinS: 30, arrive: true,
      shot: { name: shot.name, seed: shot.seed, settings: shot.settings } });
  }
  expect(show).not.toHaveBeenCalled();
});
