import { existingWork } from '../engine/run/jobs/index';
import { spanLog } from '../engine/run/profile/span-log';
import type { BareRequest } from '../engine/render/frame/choice';
import type { BareSelection } from './selection';

let told = 0;

export async function answerFrame(selection: BareSelection, request: BareRequest, wake: () => void) {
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
    const { workerBytes } = await import('./workers/bytes');
    result.memory = { ...selection.memory(existingWork()), ...await workerBytes(existingWork()) };
  }
  const done = spanLog.since(told);
  told = done.seen;
  if (done.spans.length) result.spans = done.spans;
  self.postMessage(result, { transfer });
}
