import { buildVersion } from '../../src/core/build';
import { existingWork } from '../../src/engine/work';
import { WORLD } from '../../src/names/place';
import { shaders } from '../../src/engine/gpu/pipelines';
import type { Engine } from '../../src/ui/engine';
import type { Interface } from '../../src/app/interface';
import { Flight, HISTORY, step, type Fault } from './flight';

export const WIDTH = 64, HEIGHT = 36;

export function recorder(engine: Engine, ui: Interface, canvas: HTMLCanvasElement, pictures: boolean) {
  const s = engine.session, r = s.renderer, flight = new Flight();
  const strip = document.createElement('canvas');
  strip.width = WIDTH;
  strip.height = HISTORY * HEIGHT;
  const context = strip.getContext('2d')!;
  let cursor = 0, build = buildVersion();
  let pending: (() => void) | undefined;
  window.addEventListener('almagest:changed', event => {
    const { stamp, file } = (event as CustomEvent).detail;
    build = `${buildVersion()} · ${file} @ ${stamp}`;
  });
  const capture = (): Fault => {
    const resources = r['resources'], jobs = existingWork(), u = s.universe;
    const cells = [...r.things.placer['held'].entries()];
    const stars = [...r.heldStars()].map(block => block.byteLength);
    const view = engine.saved(), frames = flight.read();
    const byKind = new Map<string, number>();
    for (const e of r.things.index.all()) byKind.set(e.kind.id, 1 + (byKind.get(e.kind.id) ?? 0));
    return {
      format: 'almagest-fault-1', build, world: WORLD, universe: engine.universe,
      address: u?.stage?.key ?? s.obs.universeAt ?? s.activeScenario.id, view, frames,
      settings: { ...ui.digicam.settings }, debug: { ...s.debug },
      held: {
        starsBytes: stars, kinds: Object.fromEntries(byKind), chosen: r.things.override,
        cells: cells.filter(([, h]) => h.there).map(([name]) => name),
        memory: r.gpu.memory?.snapshot(), pipelines: shaders.made, frame: s.lastTelemetry?.held,
        items: resources?.items?.state, faults: r.gpu.faults.log,
      },
      asked: {
        cells: cells.filter(([, h]) => !h.there).map(([name]) => name),
        running: jobs ? [...jobs['running'].values()].map(w => w.source.id) : [],
        queue: jobs && [...jobs['pending'].values()].map(w => [w.source.id, w.job]), pipelines: shaders.asked,
        settings: r.things.chosen, flight: engine.given,
      },
      pictures: frames.some(f => f.picture !== undefined) ? strip.toDataURL() : undefined,
    };
  };
  const finish = () => {
    if (!flight.read().length) flight.add(step(s.camera, s.clock.now, performance.now()));
    return capture();
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) pending?.(); });
  return {
    frame(nowMs: number, drawn: boolean) {
      const f = step(s.camera, s.clock.now, nowMs);
      if ((pictures || pending) && drawn) {
        context.drawImage(canvas, 0, cursor * HEIGHT, WIDTH, HEIGHT);
        f.picture = cursor;
      }
      cursor = flight.add(f);
      pending?.();
    },
    async keep() {
      if (pending) throw Error('A recording is already being saved');
      if (document.hidden || !r.ready || s.scriptedRafActive || r.gpu.faults.stopped) return finish();
      return new Promise<Fault>((done, fail) => {
        pending = () => {
          pending = undefined;
          try { done(finish()); } catch (e) { fail(e); }
        };
        s.showAgain();
      });
    },
  };
}
