import { existingWork } from '../engine/run/jobs/index';
import { jobTimes } from '../engine/run/jobs/crew';
import { anyVectorOverlayActive } from '../engine/run/config/debug-overlay';
import type { BareRequest } from '../engine/render/frame/choice';
import type { BareSelection } from './selection';

let told = 0;

export async function answerFrame(selection: BareSelection, request: BareRequest, wake: () => void) {
  if (request.profile && !jobTimes.log) await import('../engine/run/profile/span-log.dev');
  if (!selection.overlay && anyVectorOverlayActive(request.debug)) {
    selection.overlay = (await import('../engine/render/views/debug/overlay.dev')).debugGeometry;
  }
  if (request.debug.fields && !selection.views) selection.views = (await import('./field/crew')).fieldViews(() => { wake(); });
  if (request.nowS !== undefined) existingWork()?.stamp(request.nowS * 1000);
  const inquiry = request.inquire && (await import('./inquiry')).inquiry(selection, request, request.inquire);
  if (request.look && !inquiry) selection.out.beside = [];
  const { result, transfer } = selection.answer(request);
  if (request.look && selection.out.beside) {
    result.catalogue = new Map(selection.out.beside.map(({ slot, level, address }) => [slot, { level, address }]));
    if (!inquiry) selection.out.beside = undefined;
  }
  if (inquiry) result.told = await inquiry(result);
  result.groundLevels = selection.ground?.levels;
  if (request.look) result.queue = existingWork()?.status();
  if (request.debug.items) result.asked = existingWork()?.list();
  if (request.measure) {
    const { workerBytes } = await import('./workers/bytes.dev');
    result.memory = { ...selection.memory(existingWork()), ...await workerBytes(existingWork()) };
  }
  if (jobTimes.log && jobTimes.log.count !== told) {
    const done = jobTimes.log.since(told);
    told = done.seen;
    result.spans = done.spans;
  }
  self.postMessage(result, { transfer });
}
