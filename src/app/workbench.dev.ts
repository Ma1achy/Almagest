import type { RendererSession } from '../session/renderer-session';
import type { Interface } from './interface';
import type { Engine } from '../ui/engine';
import type { FrameTelemetry } from '../engine/renderer';
import { downloadBlob } from '../ui/download';
import { heard } from '../core/spawn';
import { sceneSources } from '../engine/renderer';
import * as surface from '../engine/surface/pipes';
import { recorder } from '../../tools/page/fault';
import { panel } from '../../tools/page/panel';
import type { Edit } from '../../tools/page/hot';
import type { Fault } from '../../tools/page/flight';
import type { BenchRequest } from '../../tools/kinds/bench';

type Request = { action: 'keep' | 'uncapped' } | { action: 'thing' } & BenchRequest | { action: 'replay'; fault: Fault };

async function photograph(session: RendererSession) {
  session.setBare(false);
  for (let i = 0; !session.renderer.ready || session.renderer.flat; i++) {
    if (i > 1200) throw Error('The full picture did not start');
    await new Promise(requestAnimationFrame);
  }
}

export function workbench(session: RendererSession, ui: Interface, engine: Engine, canvas: HTMLCanvasElement, draw: (now: number) => FrameTelemetry | null) {
  const hot = import.meta.hot!, query = new URLSearchParams(location.search);
  const show = panel(), flight = recorder(engine, ui, canvas, query.has('fault'));
  const error = (e: unknown) => { console.error(e); show(String(e)); };
  let rateKey = query.has('bare') || query.has('uncapped');
  let edits = Promise.resolve(), previous = { surface, sceneSources }, running: AbortController | undefined;
  hot.on('almagest:edit', (edit: Edit) => {
    edits = edits.then(async () => {
      const { reload } = await import('../../tools/page/reload');
      previous = await reload(session, edit, previous);
      show('');
    }).catch(e => error(`${edit.file} · ${e}`));
  });
  const toggle = async () => {
    rateKey = true;
    if (session.renderer.bare) {
      session.uncapped = !session.uncapped;
      session.showAgain();
      return;
    }
    if (running) { running.abort(); return; }
    const stop = running = new AbortController();
    try {
      show('Measuring the full picture');
      const { uncapped } = await import('../../tools/page/rate');
      await uncapped(session, canvas, draw, stop.signal, show);
      show('');
    } catch (e) { if (!stop.signal.aborted) throw e; show(''); }
    finally { stop.abort(); running = undefined; }
  };
  const command = async (c: Request) => {
    if (c.action === 'keep') return { fault: await flight.keep() };
    ui.digicam.menu?.leave();
    if (c.action === 'thing') {
      const { bench } = await import('../../tools/kinds/bench');
      // The levels of a thing are its meshes, which the bare engine does not draw: it steps aside until the bench closes.
      const { bare } = session.renderer;
      if (bare) await photograph(session);
      bench(session, c, () => { if (bare) session.setBare(true); });
      ui.digicam.opened();
      ui.glass.ask();
      return { kind: c.kind, seed: c.seed };
    }
    if (c.action === 'uncapped') { heard(toggle().catch(error), 'Measurement failed'); return { mode: session.renderer.bare ? 'bare' : 'full picture' }; }
    if (c.action === 'replay') {
      const { replay } = await import('../../tools/page/replay');
      show('Replaying the flight');
      const result = await replay(engine, ui, canvas, c.fault);
      show(`${result.frames} frames · ${result.compared.length} pictures compared · worst change ${result.worst ?? 'not measured'} / 255`);
      return result;
    }
    throw Error('Unknown development command');
  };
  const focus = () => hot.send('almagest:focus');
  focus();
  window.addEventListener('focus', focus);
  hot.on('almagest:command', (c: Request) => {
    heard(command(c).then(result => hot.send('almagest:answer', result), e => {
      error(e);
      hot.send('almagest:answer', { error: String(e) });
    }), 'Development command failed');
  });
  window.addEventListener('keydown', e => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (e.altKey && e.code === 'KeyK') {
      e.preventDefault();
      heard(flight.keep().then(f => downloadBlob(JSON.stringify(f), 'fault.json', 'application/json')), 'Could not keep this moment');
    } else if (!e.altKey && e.code === 'KeyU' && rateKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      heard(toggle().catch(error), 'Measurement failed');
    }
  }, true);
  if (query.has('bare')) show('Bare mode not in yet · U to measure the full picture');
  if (query.has('uncapped')) heard(toggle().catch(error), 'Measurement failed');
  return flight;
}
