import { failed, succeeded, type Result } from '../../../../core/result';
import { mixOf, paletteProblems, type BandColour } from '../../../cosmos/galaxy/spectrum/band-colours';
import type { SpectrumFault } from '../inspect';
import type { LightOf } from '../gives';
import { measureFilter } from './filters';

function palette(ids: readonly string[], text: string | undefined): Result<BandColour[], SpectrumFault> {
  const colours = text?.split(',') ?? ['ff0000', '00ff00', '0000ff'];
  if (colours.length !== ids.length || colours.some(hex => !/^[a-f0-9]{6}$/i.test(hex))) {
    return failed({ kind: 'usage', say: 'Give three filters in RGB order or one six-digit sRGB colour per filter.' });
  }
  const choices: BandColour[] = ids.map((band, i) => {
    const rgb = parseInt(colours[i]!, 16);
    return { band, colour: [rgb >> 16, (rgb >> 8) & 255, rgb & 255].map(c => c / 255) as [number, number, number] };
  });
  const errors = paletteProblems(choices);
  return errors.length ? failed({ kind: 'usage', say: errors.join(' ') }) : succeeded(choices);
}

export function filteredSpectrum(light: LightOf, ids: readonly string[], composite: boolean, colours?: string) {
  const choices = composite ? palette(ids, colours) : undefined;
  if (choices && !choices.ok) return choices;
  const filters = [];
  const means = new Map<string, number>();
  for (const id of ids) {
    const measured = measureFilter(id, light.gives);
    if (!measured.ok) return measured;
    filters.push(measured.value);
    means.set(id, measured.value.meanWattsPerHz);
  }
  if (!choices) return succeeded({ filters });
  const channels = mixOf(choices.value);
  const rgbWattsPerHz = channels.map(terms => terms.reduce((sum, term) => sum + term.weight * means.get(term.bandId)!, 0));
  return succeeded({ filters, palette: choices.value, channels, rgbWattsPerHz });
}
