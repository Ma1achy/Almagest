import { answering } from '../../core/spawn';
import type { BareRequest } from '../../engine/bare-choice';
import type { FlatChange } from '../../universe/flat-catalogue';
import type { FlatBodies } from './bodies';
import type { BareSelection } from './selection';

interface Crew { begin(): void; memory(): Promise<Record<string, number>> }
export interface Work {
  /** Makes the pages of ground that a frame asked for. */ crew?: Crew;
  /** The galaxies round the first scene, where nobody sends them; found after its first picture. */ around?: () => void;
  /** The code that draws ground, fetched when the first ground is near. */ ground?: () => Promise<{ ground: FlatBodies; crew: Crew }>;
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
      const made = await work.ground();
      selection.ground = made.ground;
      work.crew = made.crew;
      work.ground = undefined;
    }
    const { result, transfer } = selection.answer(request);
    result.aroundMs = aroundMs;
    work.crew?.begin();
    if (data.measure) result.memory = { ...selection.memory(work.crew), ...await work.crew?.memory() };
    self.postMessage(result, { transfer });
  });
}
