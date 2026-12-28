import type { SoundMedium } from '../../../makers/shared/sound/wave/medium';
import type { Result } from '../../../core/result';
import { emit, stripOf, type Wanted } from '../emit';
import type { SoundFault } from '../hear';
import type { Strip } from './protocol';

export interface StripsAsked { readonly wanted: readonly Wanted[]; readonly medium: SoundMedium }
export type StripAnswer = Result<Strip, SoundFault>;
declare const self: { onmessage: ((event: MessageEvent<StripsAsked>) => void) | null; postMessage(answer: StripAnswer, transfer: Transferable[]): void };

self.onmessage = ({ data: { wanted, medium } }) => {
  for (const want of wanted) {
    const strip = stripOf(emit, want, medium);
    self.postMessage(strip, strip.ok ? [strip.value.samples.buffer] : []);
  }
};
