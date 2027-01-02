import type { Bands } from '../../../core/physics/light/emission/bands';
import { succeeded } from '../../../core/result';
import type { Common } from '../../../universe/common';
import { cosmologyIn } from '../../../universe/cosmology';
import type { JobSource } from '../../run/jobs/queue';
import { channelsOf } from '../picture/bands';
import { webBands } from './spectrum';

export interface WebBandAsk { readonly bands: Bands; readonly how: Common }

export function makeWebBands({ bands, how }: WebBandAsk) {
  const channels = channelsOf(bands);
  return channels.ok ? succeeded(webBands(channels.value, cosmologyIn(how))) : channels;
}

export const webBandWork = { id: 'web spectra', jobs: {
  // source: seed 21 processor twin profile
  integrate: { estimateMs: 320, remember: true, run: makeWebBands },
} } satisfies JobSource;
