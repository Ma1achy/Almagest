import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../src/core/camera';
import type { FlatCatalogue } from '../../src/engine/flat-catalogue';
import { BareWeb } from '../../src/session/bare/web';
import type { WebRequest } from '../../src/session/bare/web.worker';
import { flightFrames } from '../../src/universe/scene-frames';
import { loadBall, type Mpc } from '../../src/session/bare/web-load';
import { WebGrowth } from '../../src/session/bare/web-growth';
import { webCentreMpc } from '../../src/session/flight-web';
import { openCatalogue } from '../../src/universe/catalogue';

it('begins a ball only when the view has left the inner half of every one, and drops all past the most', () => {
  const growth = new WebGrowth(10, 100, [0, 0, 0]);
  expect(growth.next([3, 0, 0])).toEqual({ centreMpc: [0, 0, 0], earlier: [], anew: false });
  expect(growth.next([4, 0, 0])).toBeUndefined();
  growth.total = 60;
  expect(growth.next([9, 0, 0])).toEqual({ centreMpc: [9, 0, 0], earlier: [[0, 0, 0]], anew: false });
  expect(growth.next([1, 0, 0])).toBeUndefined();
  growth.total = 120;
  expect(growth.next([30, 0, 0])).toEqual({ centreMpc: [30, 0, 0], earlier: [], anew: true });
  expect(new WebGrowth(10, 100, [0, 0, 0]).next([50, 0, 0])!.centreMpc).toEqual([50, 0, 0]);
});

it('gives each galaxy of overlapping balls once, as whole rows of the catalogue', () => {
  const sky = openCatalogue({ seed: 1 }), radiusMpc = 6;
  const a = [...webCentreMpc] as Mpc, b: Mpc = [a[0] + 7, a[1], a[2]];
  const names = (centreMpc: Mpc, earlier: Mpc[]) => {
    const found: string[] = [];
    loadBall(sky, { centreMpc, earlier }, radiusMpc, (_, rows) => {
      expect(rows.gpu.byteLength).toBeGreaterThan(0);
      for (let i = 0; i < rows.count; i++) found.push(rows.name[2 * i] + ':' + rows.name[2 * i + 1]);
    });
    return found;
  };
  const first = names(a, []), alone = names(b, []), second = names(b, [a]);
  expect(second.length).toBeGreaterThan(0);
  expect(second.length).toBeLessThan(alone.length);
  expect(second.filter(n => first.includes(n))).toEqual([]);
  expect(new Set([...first, ...second])).toEqual(new Set([...first, ...alone]));
}, 120000);

it('keeps the web on show until the one that replaces it is whole', () => {
  const sent: WebRequest[] = [];
  const worker = { onmessage: null as unknown as (event: { data: unknown }) => void, postMessage: (r: WebRequest) => { sent.push(r); }, terminate: vi.fn() };
  let held = 0;
  const catalogue = { count: 0, add: (words: Uint32Array) => { held += words.length / 12; }, destroy: vi.fn(() => { held = 0; catalogue.count = 0; }) };
  const web = new BareWeb(1, catalogue as unknown as FlatCatalogue, () => {}, () => worker as unknown as Worker);
  const camera = defaultCamera(320, 240), frames = flightFrames(1);
  const look = (x: number) => { camera.panGal = [x, 0, 0]; web.follow(camera, frames); };
  const deliver = (galaxies: number) => { worker.onmessage({ data: { marks: new Uint32Array(12 * galaxies) } }); };
  look(0);
  expect(sent).toHaveLength(1);
  deliver(9_000_000 / 1000);
  expect(catalogue.count).toBe(9000);
  // While one ball is being made no other is asked for.
  look(1e6);
  expect(sent).toHaveLength(1);
  worker.onmessage({ data: { done: true } });
  web['growth'].total = 9e6;
  look(1e6);
  expect(sent[1]!.earlier).toEqual([]);
  deliver(5);
  expect(catalogue.destroy).not.toHaveBeenCalled();
  expect(catalogue.count).toBe(9000);
  worker.onmessage({ data: { done: true } });
  expect([catalogue.count, held]).toEqual([5, 5]);
  web.destroy();
  expect(worker.terminate).toHaveBeenCalled();
});
