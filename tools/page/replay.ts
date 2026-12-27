import { difference } from '../../src/app/measure/picture';
import type { Picture } from '../../src/app/measure/picture-data';
import { Runner, type Driven } from '../../src/app/measure/runner';
import { WORLD } from '../../src/names/place';
import { NO_FLY_INPUT } from '../../src/session/renderer-session';
import type { Engine } from '../../src/ui/engine';
import type { Interface } from '../../src/app/interface';
import { read } from '../../src/universe/clock';
import { cameraAtStep, validate, type Fault } from './flight';
import { WIDTH, HEIGHT } from './fault';
import { isUniverse } from '../../src/names/universe';
import { readLink } from '../../src/ui/history';

export async function replay(engine: Engine, ui: Interface, canvas: HTMLCanvasElement, fault: Fault) {
  validate(fault);
  if (fault.world !== WORLD || !isUniverse(fault.universe) || !readLink(fault.view.hash)) throw Error('Incompatible world or view');
  const s = engine.session, { device } = s.renderer;
  if (!device || s.scriptedRafActive) throw Error('A free WebGPU session is needed');
  const src = new Image(), flat = document.createElement('canvas');
  flat.width = WIDTH;
  flat.height = HEIGHT;
  const ctx = flat.getContext('2d', { willReadFrequently: true })!;
  const picture = (source: CanvasImageSource, row?: number): Picture => {
    if (row === undefined) ctx.drawImage(source, 0, 0, WIDTH, HEIGHT);
    else ctx.drawImage(source, 0, row * HEIGHT, WIDTH, HEIGHT, 0, 0, WIDTH, HEIGHT);
    return ctx.getImageData(0, 0, WIDTH, HEIGHT);
  };
  if (fault.pictures) { src.src = fault.pictures; await src.decode(); }
  const before = s.frameSeconds, stop = new AbortController();
  const compared: { frame: number; worst: number; over2: number }[] = [];
  s.scriptedRafActive = true;
  try {
    if (!engine.restore({ ...fault.view, universe: fault.universe })) throw Error('The saved place could not be opened');
    Object.assign(ui.digicam.settings, fault.settings);
    Object.assign(s.debug, fault.debug);
    s.renderer.things.chosen = fault.held.chosen;
    s.advance(0, NO_FLY_INPUT, true);
    const { frames } = fault;
    const delta = (i: number) => i ? frames[i]!.timeMs - frames[i - 1]!.timeMs : 0;
    let index = 0;
    const runner = new Runner<Driven>({
      device,
      pose(_, i) { index = i; },
      draw() {
        const f = frames[index]!;
        if (s.refused || s.renderer.device !== device) throw Error('The recorded scene is unavailable');
        if (!s.universe?.ready) { s.advance(0, NO_FLY_INPUT, true); return 'busy'; }
        engine.setMoment(read(f.clock));
        const eye = cameraAtStep(f, s.flightFrames());
        for (const k of Object.keys(s.camera)) if (!(k in eye)) Reflect.deleteProperty(s.camera, k);
        Object.assign(s.camera, eye);
        s.frameSeconds = delta(index) / 1000;
        s.advance(0, NO_FLY_INPUT, true);
        s.markDirty();
        const tel = s.frame(performance.now());
        return tel && !tel.held ? 'drawn' : 'busy';
      },
    }, stop.signal);
    await runner.records({ move: 'rest', frames: frames.length, stepMs: delta, each(i, how) {
      if (how !== 'drawn') throw Error(`Could not draw frame ${i}`);
      const row = frames[i]!.picture;
      if (row === undefined) return;
      const { worst, over2 } = difference(picture(src, row), picture(canvas));
      compared.push({ frame: i, worst, over2 });
    } });
    return { frames: frames.length, compared, worst: compared.length ? Math.max(...compared.map(x => x.worst)) : null };
  } finally {
    stop.abort();
    s.frameSeconds = before;
    s.scriptedRafActive = false;
    s.markDirty();
  }
}
