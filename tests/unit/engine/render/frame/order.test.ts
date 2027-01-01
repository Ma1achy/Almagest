import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { Hosts, type Guest, type Host } from '../../../../../src/engine/render/frame/hosts';
import { SURFACE_HITS } from '../../../../../src/engine/render/frame/order';

interface Frame { shade?: string; colour?: string }

function host(name: Host<Frame>['name'], events: string[], access: Partial<Host<Frame>>): Host<Frame> {
  return {
    name, needs: [], bytes: 0, chipMs: null,
    prepare() { events.push('prepare ' + name); return true; },
    draw() { events.push('draw ' + name); return true; },
    destroy() { events.push('release ' + name); },
    ...access,
  };
}

function guest(host: Host<Frame>, events: string[]): Guest<Frame> {
  return { name: host.name, load: async () => succeeded(host), attached: () => { events.push('attach ' + host.name); } };
}

it('runs producers before readers and keeps the registration order among available passes', async () => {
  const hosts = new Hosts<Frame>(), events: string[] = [];
  const members = [
    host('lens', events, { needs: ['colour'] }),
    host('surface', events, { needs: ['shade'], writes: ['colour'] }),
    host('point', events, {}),
    host('solid', events, { writes: ['shade'] }),
  ];
  expect((await hosts.open(members.map(part => guest(part, events)), new Set(members.map(part => part.name)))).ok).toBe(true);
  hosts.prepare({});
  hosts.draw({});
  expect(events).toEqual(['attach', 'prepare', 'draw'].flatMap(action => ['point', 'solid', 'surface', 'lens'].map(name => action + ' ' + name)));
  expect(hosts.readings[2]).toMatchObject({ name: 'surface', reads: ['shade'], writes: ['colour'] });
  hosts.destroy();
});

it('runs reads of completed surface hits after the writers', async () => {
  const hosts = new Hosts<Frame>(), events: string[] = [];
  const encodeSurfaceHits = () => succeeded(undefined);
  const members = [
    host('ball', events, { needs: [SURFACE_HITS], encodeSurfaceHits }),
    host('water', events, { encodeSurfaceHits }),
    host('surface', events, { encodeSurfaceHits }),
  ];
  expect((await hosts.open(members.map(part => guest(part, events)), new Set(members.map(part => part.name)))).ok).toBe(true);
  expect(hosts.readings.map(({ name }) => name)).toEqual(['water', 'surface', 'ball']);
  expect(hosts.readings[0]).toMatchObject({ name: 'water', reads: [], writes: ['surface hits'] });
  hosts.destroy();
});

it('refuses a dependency cycle and releases every opened host before attaching any', async () => {
  const hosts = new Hosts<Frame>(), events: string[] = [];
  const members = [
    host('solid', events, { needs: ['colour'], writes: ['shade'] }),
    host('surface', events, { needs: ['shade'], writes: ['colour'] }),
    host('point', events, {}),
  ];
  const opened = await hosts.open(members.map(part => guest(part, events)), new Set(members.map(part => part.name)));
  expect(opened).toMatchObject({ ok: false, error: { kind: 'pass-dependencies', hosts: ['solid', 'surface'] } });
  expect(events).toEqual(['release point', 'release surface', 'release solid']);
  expect(hosts.readings).toEqual([]);
});
