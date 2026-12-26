import { answering } from '../../core/spawn';
import { existingWork } from '../../engine/work';
import type { BareRequest } from '../../engine/bare-choice';
import type { FlatChange } from '../../universe/flat-catalogue';
import type { FlatBodies } from './bodies';
import type { BareSelection } from './selection';
import { workerBytes } from './worker-bytes';

export interface Work {
  /** The galaxies round the first scene, where nobody sends them; found after its first picture. */ around?: () => void;
  /** The code that draws ground, fetched when the first ground is near. */ ground?: () => Promise<FlatBodies>;
}

/** Answers the page's requests, one frame each. A new scene is shown at once as its mark, then with its stars. */
export function answerFrames(selection: BareSelection, work: Work = {}) {
  self.onmessage = answering(async ({ data }: MessageEvent<BareRequest | FlatChange>) => {
    if ('positions' in data) { selection.catalogue.stage(data); return; }
    let request = data;
    if (data.font && data.params && !data.empty) {
      const { result, transfer } = selection.answer(data, true);
      self.postMessage(result, { transfer });
      request = { ...data, font: undefined };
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
    const { result, transfer } = selection.answer(request);
    result.aroundMs = aroundMs;
    if (data.measure) result.memory = { ...selection.memory(existingWork()), ...await workerBytes(existingWork()) };
    self.postMessage(result, { transfer });
  });
}
