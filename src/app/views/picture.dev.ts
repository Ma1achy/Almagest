import type { BareRenderer } from '../../engine/render/frame/render.gpu';
import type { Refusal } from '../../engine/render/gpu/recovery/faults';
import { bareStatus, formatStatusLines } from '../../ui/agent/subjects/status.dev';

export function bareReading(flat: BareRenderer, refusal?: Refusal) {
  const { numbers: n, host: { stats: s, time } } = flat;
  const boot = flat.startup;
  const chip = time?.ms == null ? 'not in yet' : time.ms.toFixed(2) + ' ms';
  const current = bareStatus(flat, refusal);
  const lateText = 'Late ' + current.late + (current.coming ? '   ' + current.coming + ' still coming' : '');
  const faultText = current.faults.length ? '   not in yet   ' + current.faults[0] : '';
  return [
    (flat.host.offscreen ? 'Bare   Uncapped   ' : 'Bare   ') + lateText + faultText,
    n.framesPerSecond ? n.framesPerSecond.toFixed(1) + ' fps   99% ' + n.p99Ms.toFixed(2) + ' ms   Worst ' + n.worstMs.toFixed(2) + ' ms' : 'Rate not in yet',
    'First ' + (n.firstMs?.toFixed(1) ?? '…') + ' ms   Detail ' + (boot.detailMs ? boot.detailMs.toFixed(1) : '…') + ' ms',
    'Device ' + boot.deviceMs.toFixed(1) + '   Open ' + boot.openMs.toFixed(1) + '   Record ' + boot.recordMs.toFixed(1) + ' ms',
    'First worker ' + boot.firstWorkerMs.toFixed(1) + '   Receive ' + boot.firstReceiveMs.toFixed(1) + '   Draw ' + boot.firstDrawMs.toFixed(1) + ' ms',
    n.replies + ' replies   ' + n.requests + ' requests   ' + n.movingFrames + ' moving frames   ' + n.skipped + ' replaced',
    'Page ' + n.pageMs.toFixed(2) + ' ms   Chip ' + chip,
    'Advance ' + n.advanceMs.toFixed(2) + '   Prepare ' + n.prepareMs.toFixed(2) + ' ms',
    'Choose ' + n.chooseMs.toFixed(2) + '   Receive ' + n.receiveMs.toFixed(2) + '   Worker ' + n.workerMs.toFixed(2) + ' ms',
    'View ' + s.viewMs.toFixed(2) + '   Upload ' + s.uploadMs.toFixed(2) + '   Submit ' + s.submitMs.toFixed(2) + ' ms',
    s.marks + ' marks   ' + s.lines + ' lines   ' + n.patches + ' patches   ' + s.letters + ' letters',
    n.visited + ' cells   galaxies drawn ' + n.galaxies + ', stand for ' + (n.standsFor ?? n.galaxies) + '   ' + n.things + ' things',
    s.written + ' bytes written   ' + s.bytes + ' bytes used',
    ...formatStatusLines(current),
    ...current.bytes.byOwner ? ['Buffer bytes ' + Object.values(current.bytes.byOwner).reduce((a, b) => a + b, 0),
      ...Object.entries(current.bytes.byOwner).map(([name, bytes]) => name.replace(/[A-Z]/g, c => ' ' + c.toLowerCase()) + ' ' + bytes)] : [],
  ].join('\n');
}

export function barePanel(session: { readonly flat?: BareRenderer; readonly gpu?: { readonly faults: { readonly refusal?: Refusal } } }) {
  let panel: HTMLOutputElement | undefined, previous: BareRenderer | undefined;
  let queued = false;
  const write = () => {
    queued = false;
    if (previous && panel) panel.textContent = bareReading(previous, session.gpu?.faults.refusal);
  };
  const show = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(write);
  };
  return () => {
    const flat = session.flat;
    if (flat !== previous) {
      if (previous) previous.host.onTime = undefined;
      previous = flat;
      if (!flat) { panel?.remove(); panel = undefined; return; }
      if (!panel) {
        panel = document.createElement('output');
        panel.style.cssText = 'position:fixed;top:auto;bottom:11em;left:8px;right:auto;padding:8px;color:white;background:#000b;white-space:pre;font:12px/1.4 monospace;pointer-events:none';
        document.body.append(panel);
      }
      flat.host.onTime = show;
    }
    show();
  };
}
