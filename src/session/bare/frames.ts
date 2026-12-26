import { answering } from '../../core/spawn';
import { existingWork } from '../../engine/work';
import type { BareRequest } from '../../engine/bare-choice';
import type { FlatSpace } from '../../engine/flat-scene';
import type { FlatChange } from '../../universe/flat-catalogue';
import type { FlatBodies } from './bodies';
import type { FieldViews } from './field-view';
import type { BareSelection } from './selection';

export interface Work {
  /** The galaxies round the first scene, where nobody sends them; found after its first picture. */ around?: () => void;
  /** The code that draws ground, fetched when the first ground is near. */ ground?: () => Promise<FlatBodies>;
  /** The code that shows fields, fetched with the first one asked for. */ fields?: () => Promise<FieldViews>;
  /** Where the web's marks are, where the page keeps them itself. */ web?: FlatSpace;
}

/** Answers the page's requests, one frame each. A new scene is shown at once as its mark, then with its stars. */
export function answerFrames(selection: BareSelection, work: Work = {}) {
  self.onmessage = answering(async ({ data }: MessageEvent<BareRequest | FlatChange>) => {
    if ('positions' in data) { selection.catalogue.stage(data); return; }
    let request = work.web ? { ...data, web: work.web } : data;
    if (data.font && data.params && !data.empty) {
      const { result, transfer } = selection.answer(request, true);
      self.postMessage(result, { transfer });
      request = { ...request, font: undefined };
    }
    let aroundMs: number | undefined;
    if (work.around) {
      const start = performance.now();
      work.around();
      work.around = undefined;
      aroundMs = performance.now() - start;
    }
    if (work.ground && data.bodies?.spheres.some(s => s.land)) {
      selection.ground = await work.ground();
      work.ground = undefined;
    }
    if (work.fields && data.debug.fields) {
      selection.views = await work.fields();
      work.fields = undefined;
    }
    const { result, transfer } = selection.answer(request);
    result.groundLevels = selection.ground?.levels;
    result.aroundMs = aroundMs;
    if (data.look) result.queue = existingWork()?.status();
    if (data.measure) {
      const { workerBytes } = await import('./worker-bytes');
      result.memory = { ...selection.memory(existingWork()), ...await workerBytes(existingWork()) };
    }
    self.postMessage(result, { transfer });
  });
}
