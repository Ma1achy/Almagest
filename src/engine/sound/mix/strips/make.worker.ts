import type { SoundMedium } from '../../../../makers/shared/sound/wave/medium';
import type { Result } from '../../../../core/result';
import type { Measurement, Measured } from '../measure';
import { emit, powerOf, stripOf, type Wanted } from '../../emit';
import type { SoundFault } from '../../hear';
import type { Strip } from '../protocol';

export interface StripsAsked { readonly wanted: readonly Wanted[]; readonly medium: SoundMedium }
export type StripAnswer = Result<Strip, SoundFault>;
export interface SpectrumAnswer { readonly measured: Measured }
declare const self: { onmessage: ((event: MessageEvent<StripsAsked | Measurement>) => void) | null; postMessage(answer: StripAnswer | SpectrumAnswer, transfer?: Transferable[]): void };

self.onmessage = ({ data }) => {
  if ('make' in data) {
    self.postMessage({ measured: powerOf(data.make, data.medium, data.start) });
    return;
  }
  const { wanted, medium } = data;
  for (const want of wanted) {
    const strip = stripOf(emit, want, medium);
    self.postMessage(strip, strip.ok ? [strip.value.samples.buffer] : []);
  }
};
