import type { BareRenderer } from '../engine/bare';
import type { RendererSession } from '../session/renderer-session';
import { GLYPHS } from '../ui/dots';

export function pictureMode(query: URLSearchParams) {
  return { bare: query.get('bare') === '1' || query.get('flight') === '1', uncapped: query.get('uncapped') === '1', font: GLYPHS };
}

export function bareReading(flat: BareRenderer) {
  const { numbers: n, host: { stats: s, time } } = flat;
  const chip = time?.ms == null ? 'not in yet' : time.ms.toFixed(2) + ' ms';
  return [
    (flat.host.offscreen ? 'Bare   Uncapped   ' : 'Bare   ') + (n.error ? 'not in yet   ' + n.error : 'Late ' + n.late),
    n.framesPerSecond ? n.framesPerSecond.toFixed(1) + ' fps   99% ' + n.p99Ms.toFixed(2) + ' ms   Worst ' + n.worstMs.toFixed(2) + ' ms' : 'Rate not in yet',
    'Page ' + n.pageMs.toFixed(2) + ' ms   Chip ' + chip,
    'Advance ' + n.advanceMs.toFixed(2) + '   Prepare ' + n.prepareMs.toFixed(2) + ' ms',
    'Choose ' + n.chooseMs.toFixed(2) + '   Receive ' + n.receiveMs.toFixed(2) + '   Worker ' + n.workerMs.toFixed(2) + ' ms',
    'View ' + s.viewMs.toFixed(2) + '   Upload ' + s.uploadMs.toFixed(2) + '   Submit ' + s.submitMs.toFixed(2) + ' ms',
    s.marks + ' marks   ' + s.lines + ' lines   ' + n.patches + ' patches   ' + s.letters + ' letters',
    n.visited + ' cells   ' + n.galaxies + ' galaxies   ' + n.things + ' things',
    s.written + ' bytes written   ' + s.bytes + ' bytes used',
  ].join('\n');
}

export function barePanel(session: RendererSession) {
  let panel: HTMLOutputElement | undefined, previous: BareRenderer | undefined;
  let queued = false;
  const write = () => {
    queued = false;
    if (previous && panel) panel.textContent = bareReading(previous);
  };
  const show = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(write);
  };
  return () => {
    const flat = session.renderer.flat;
    if (flat !== previous) {
      if (previous) previous.host.onTime = undefined;
      previous = flat;
      if (!flat) { panel?.remove(); panel = undefined; return; }
      if (!panel) {
        panel = document.createElement('output');
        panel.style.cssText = 'position:fixed;bottom:8px;right:8px;padding:8px;color:white;background:#000b;white-space:pre;font:12px/1.4 monospace;pointer-events:none';
        document.body.append(panel);
      }
      flat.host.onTime = show;
    }
    show();
  };
}
