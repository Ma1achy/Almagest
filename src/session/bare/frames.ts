import { existingWork } from '../../engine/work';
import type { BareRequest } from '../../engine/bare-choice';
import type { BareSelection } from './selection';

export async function answerFrame(selection: BareSelection, request: BareRequest, wake: () => void) {
  if (request.debug.fields && !selection.views) selection.views = (await import('./field-crew')).fieldViews(() => { wake(); });
  const { result, transfer } = selection.answer(request);
  result.groundLevels = selection.ground?.levels;
  if (request.look) result.queue = existingWork()?.status();
  if (request.measure) {
    const { workerBytes } = await import('./worker-bytes');
    result.memory = { ...selection.memory(existingWork()), ...await workerBytes(existingWork()) };
  }
  self.postMessage(result, { transfer });
}
