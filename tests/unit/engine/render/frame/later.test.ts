import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { Hosts, type FlatFrame, type Host } from '../../../../../src/engine/render/frame/hosts';
import { laterHost } from '../../../../../src/engine/render/frame/later';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { simulated } from '../../../session/device';

interface Seen { readonly holds: boolean }
function part() {
  let give!: (host: Host<Seen>) => void;
  const open = vi.fn(() => new Promise<Host<Seen>>(done => { give = done; }));
  const real = { name: 'water', needs: [], bytes: 7, chipMs: null, reusable: true, prepare: vi.fn(() => true), draw: () => true, destroy: vi.fn(), giveLight: () => undefined } as unknown as Host<Seen>;
  return { open, real, give: async () => { give(real); await Promise.resolve(); await Promise.resolve(); } };
}
const held = (open: () => Promise<Host<Seen>>, bareOnly?: true) => {
  const hosts = new Hosts<Seen>();
  hosts.add(laterHost<Seen>({ name: 'water', needs: [], laysHits: true, ...bareOnly && { bareOnly }, asks: frame => frame.holds, open }));
  return hosts;
};

it('opens a part that the scene has nothing for only after the first picture, which does not wait for it', () => {
  const { open } = part(), hosts = held(open);
  hosts.prepareForLight({ holds: false });
  expect(open).not.toHaveBeenCalled();
  expect(hosts.firstWaits).toBe(false);
  hosts.firstShown();
  hosts.prepareForLight({ holds: false });
  hosts.prepareForLight({ holds: false });
  expect(open).toHaveBeenCalledTimes(1);
  expect(hosts.firstWaits).toBe(false);
});

it('opens at once what the scene holds, and only the first picture waits for it', async () => {
  const { open, give, real } = part(), hosts = held(open), joined = hosts.joined = vi.fn();
  hosts.prepareForLight({ holds: true });
  expect(open).toHaveBeenCalledTimes(1);
  expect(hosts.firstWaits).toBe(true);
  await give();
  expect(joined).toHaveBeenCalledTimes(1);
  expect(hosts.firstWaits).toBe(false);
  hosts.prepareForLight({ holds: true });
  expect(real.prepare).toHaveBeenCalledTimes(1);
});

it('does not hold up a picture in light by a part that only the bare view draws', () => {
  const { open } = part(), hosts = held(open, true);
  hosts.prepareForLight({ holds: true });
  expect(open).not.toHaveBeenCalled();
  expect(hosts.firstWaits).toBe(false);
  hosts.prepare({ holds: true });
  expect(open).toHaveBeenCalledTimes(1);
});

it('puts away a part that comes after the picture has ended', async () => {
  const { open, give, real } = part(), hosts = held(open);
  hosts.prepare({ holds: true });
  hosts.destroy();
  await give();
  expect(real.destroy).toHaveBeenCalledTimes(1);
});

it('has the first picture of the bare view wait, too, for the parts that it draws', async () => {
  const { device, canvas } = simulated(), host = valueOf(await FlatHost.create(device, canvas)), { open, give, real } = part();
  const holds = (frame: FlatFrame) => frame.scene.spectra.count >= 0;
  host.picture.add(laterHost<FlatFrame>({ name: 'point', needs: [], bareOnly: true, asks: holds, open: open as never }));
  const frame = { scene: new FlatScene(), camera: defaultCamera(), frames: flightFrames(1), force: false } as unknown as FlatFrame;
  expect(host.prepare(frame)).toBe(false);
  await give();
  expect(host.prepare(frame)).toBe(true);
  expect(real.prepare).toHaveBeenCalled();
  host.destroy();
});
