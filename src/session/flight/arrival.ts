import { spawn, noteFault } from '../../core/workers/spawn';
import type { Post, Reply } from '../../universe/web/pool';
import { recordBuild } from '../../core/runtime/build';
import { workShelf } from '../../engine/run/jobs/index';
import { nowIn } from '../../universe/time/now';
import { firstSky } from '../../universe/sky/opening';
import { seedOf } from '../../core/random/universe';
import { commonIn, type Common } from '../../universe/common';
import { type Host, Universe, type Start } from '../universe';

interface Opening {
  universe: Universe;
  start?: Start;
  ready: Promise<void>;
}

const waiting = new WeakMap<Host, Opening>();

function begin(host: Host, seed: number, how: Common, start?: Start): Opening {
  const universe = createUniverse(host, seed, how);
  const build = recordBuild(), shelf = workShelf();
  const ready = build && shelf ? universe.remember(build, shelf) : Promise.resolve();
  return { universe, start, ready };
}

export function prepareOpening(host: Host, seed: number, start: Start, how: Common) {
  if (typeof Worker === 'undefined') return;
  waiting.get(host)?.universe.close();
  const item = begin(host, seed, how, start);
  waiting.set(host, item);
  const stop = () => {
    if (waiting.get(host) !== item) return;
    waiting.delete(host);
    item.universe.close();
  };
  void item.ready.then(() => {
    if (waiting.get(host) === item) return item.universe.prepareStart(start);
  }).catch(error => {
    if (waiting.get(host) !== item) return;
    stop();
    noteFault('Could not prepare the opening view', String(error));
  });
  return stop;
}

export async function openUniverse(host: Host, at?: string, start?: Start, made?: (u: Universe) => void): Promise<Universe> {
  const seed = seedOf(host.obs), how = commonIn(host.obs), ahead = waiting.get(host);
  const use = ahead && !at && start && start === ahead.start && ahead.universe.seed === seed && ahead.universe.now === nowIn(how, host.clock?.now);
  const { universe, ready } = use ? ahead : begin(host, seed, how, start);
  if (use) waiting.delete(host);
  made?.(universe);
  let opened = false;
  try {
    await ready;
    await universe.open(at, start, async () => {
      const sky = await firstSky();
      if (sky.ok) return sky.value;
      noteFault(sky.error.message);
      return undefined;
    });
    opened = true;
    return universe;
  } finally {
    if (!opened) universe.close();
  }
}

function workerPost(worker: Worker): Post {
  let current: Post['onmessage'] = null;
  return {
    postMessage: (message, transfer) => transfer ? worker.postMessage(message, transfer) : worker.postMessage(message),
    get onmessage() { return current; },
    set onmessage(handler: Post['onmessage']) {
      current = handler;
      worker.onmessage = handler ? event => handler({ data: event.data as Reply }) : null;
    },
    terminate: () => worker.terminate(),
  };
}

function createUniverse(host: Host, seed: number, how: Common) {
  const cores = globalThis.navigator?.hardwareConcurrency ?? 4;
  const make = (failed: (why: string) => void): Post => workerPost(
    spawn('universe', () => new Worker(new URL('../../universe/catalogue/query.worker.ts', import.meta.url), { type: 'module' }), failed),
  );
  return new Universe(host, make, Math.max(1, Math.min(4, cores - 2)), seed, how);
}
