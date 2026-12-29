import { succeeded } from '../../../../core/result';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import type { SpectralBand } from '../face';
import type { LightOf } from '../gives';
import type { PlaceSourcesReading } from '../sources/records';

type SourceRow = PlaceSourcesReading | { band: SpectralBand; error: AnswerFault };

export function readSources(light: LightOf, bands: readonly SpectralBand[]): Answer<SourceRow[]> {
  const sources: SourceRow[] = [];
  for (const band of bands) {
    const result = light.sources(band);
    if (result.ok) sources.push(result.value);
    else if (result.error.kind === 'outside-law' && bands.length > 1) sources.push({ band, error: result.error });
    else return result;
  }
  return succeeded(sources);
}
