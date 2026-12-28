import { REGISTERED_BANDS } from '../../../makers/galaxy/spectrum/bands.gen';
import type { SurveyPresetId } from '../../../makers/galaxy/spectrum/instrument-ids.gen';
import { SURVEY_PRESETS as RAW } from '../../../makers/galaxy/spectrum/survey-presets.gen';

export type Colour = readonly [number, number, number];
export interface BandColour {
  band: string;
  colour: Colour;
  weight?: number;
}
export interface BandPalette { name: string; source?: string; bands: BandColour[] }
interface Term { bandId: string; weight: number; nebularDeltaOnly?: boolean }
export type ChannelMix = [Term[], Term[], Term[]];

export const MAX_BANDS = 12;
export const BAND_LAYERS = 3;
const info = new Map(REGISTERED_BANDS.map(b => [b.id, b]));
const linear = (x: number) => { const v = Math.min(1, Math.max(0, x)); return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };

export function paletteProblems(bands: readonly BandColour[]): string[] {
  const out: string[] = [], seen = new Set<string>();
  if (!bands.length) out.push('A palette needs a band.');
  if (bands.length > MAX_BANDS) out.push(`At most ${MAX_BANDS} bands.`);
  for (const b of bands) {
    if (!info.has(b.band)) out.push(`Unknown band ${b.band}.`);
    if (seen.has(b.band)) out.push(`${b.band} is in twice.`);
    seen.add(b.band);
    if (b.colour.length !== 3 || !b.colour.every(x => Number.isFinite(x) && x >= 0 && x <= 1)) out.push(`The colour of ${b.band} is not three numbers from 0 to 1.`);
    if (b.weight !== undefined && !(Number.isFinite(b.weight) && b.weight >= 0)) out.push(`The strength of ${b.band} is not a number from 0 up.`);
  }
  if (!out.length && !bands.some(b => (b.weight ?? 1) > 0 && b.colour.some(x => x > 0))) out.push('Every band is black.');
  return out;
}

export function mixOf(bands: readonly BandColour[]): ChannelMix {
  return [0, 1, 2].map(c => {
    const terms = bands.map(b => ({ bandId: b.band, weight: (b.weight ?? 1) * linear(b.colour[c]!) })).filter(t => info.has(t.bandId) && t.weight > 1e-3).sort((a, b) => b.weight - a.weight);
    const sum = terms.reduce((s, t) => s + t.weight, 0);
    return terms.map(t => ({ ...t, weight: t.weight / sum }));
  }) as ChannelMix;
}

let made: { key: string; mix: ChannelMix | undefined } = { key: '', mix: undefined };
export function channelMixFor(o: { bandPalette?: readonly BandColour[]; surveyPreset: SurveyPresetId }): ChannelMix | undefined {
  if (!o.bandPalette?.length) return (RAW as Partial<Record<string, { channelMix?: ChannelMix }>>)[o.surveyPreset]?.channelMix;
  const key = JSON.stringify(o.bandPalette);
  if (key !== made.key) made = { key, mix: paletteProblems(o.bandPalette).length ? undefined : mixOf(o.bandPalette) };
  return made.mix;
}
const planck = (um: number, kelvin: number) => { const x = 14387.77 / (um * kelvin); return um ** -3 / Math.expm1(x); };
const WHITE_KELVIN = 5900;
export function whiteOf(bands: readonly BandColour[]): [number, number, number] {
  const light = mixOf(bands).map(t => t.reduce((s, x) => s + x.weight * planck(info.get(x.bandId)!.effectiveWavelengthUm, WHITE_KELVIN), 0)), share = [.2126, .7152, .0722];
  const sum = light.reduce((s, l, c) => s + share[c]! * l, 0), all = share.reduce((s, x, c) => s + (light[c] ? x : 0), 0);
  return light.map(l => l > 0 ? sum / all / l : 1) as [number, number, number];
}
export function leadBands(bands: readonly BandColour[]): [string, string, string] {
  const mix = mixOf(bands), any = mix.flat()[0]?.bandId ?? REGISTERED_BANDS[0]!.id;
  return mix.map(t => t[0]?.bandId ?? any) as [string, string, string];
}


const RED: Colour = [1, 0, 0], GREEN: Colour = [0, 1, 0], BLUE: Colour = [0, 0, 1];
export const PALETTES = {
  cliffs: { name: 'Webb, six bands', source: 'NASA, ESA, CSA, STScI: Cosmic Cliffs in the Carina Nebula, NIRCam compass image (colour key), science.nasa.gov',
    bands: [{ band: 'jwst.nircam.f444w', colour: RED }, { band: 'jwst.nircam.f335m', colour: [1, .55, 0] }, { band: 'jwst.nircam.f470n', colour: [1, 1, 0] },
      { band: 'jwst.nircam.f200w', colour: GREEN }, { band: 'jwst.nircam.f187n', colour: [0, 1, 1] }, { band: 'jwst.nircam.f090w', colour: BLUE }] },
  jets: { name: 'Webb, narrow bands', source: 'NASA, ESA, CSA, STScI: Carina Nebula Jets, NIRCam narrowband compass image (colour key), science.nasa.gov',
    bands: [{ band: 'jwst.nircam.f470n', colour: RED }, { band: 'jwst.nircam.f444w', colour: GREEN }, { band: 'jwst.nircam.f187n', colour: BLUE }] },
  'phangs-hst': { name: 'Hubble, ultraviolet to red',
    source: 'PHANGS-HST composites by J. Schmidt: F814W red, F555W green, F438W, F336W and F275W together blue (archive.stsci.edu/hlsp/phangs/phangs-hst)',
    bands: [
      { band: 'hst.wfc3.f814w', colour: RED }, { band: 'hst.wfc3.f555w', colour: GREEN },
      { band: 'hst.wfc3.f438w', colour: BLUE }, { band: 'hst.wfc3.f336w', colour: BLUE },
      { band: 'hst.wfc3.f275w', colour: BLUE }
    ] },
} as const satisfies Record<string, BandPalette>;

function channels(value: (index: 0 | 1 | 2) => number): Colour {
  return [value(0), value(1), value(2)];
}

export function paletteOfSurvey(id: SurveyPresetId): BandPalette | null {
  const s = (RAW as Partial<Record<string, { label: string; bandIds: readonly string[]; channelMix?: ChannelMix }>>)[id];
  if (!s) return null;
  const rows = s.channelMix ?? s.bandIds.map(bandId => [{ bandId, weight: 1 }]);
  const ids = [...new Set(rows.flat().filter(t => !('nebularDeltaOnly' in t && t.nebularDeltaOnly)).map(t => t.bandId))].filter(b => info.has(b));
  const encode = (x: number) => x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055;
  return { name: s.label, source: `the survey preset ${id}`, bands: ids.map(band => {
    const l = rows.map(r => r.filter(t => t.bandId === band).reduce((a, t) => a + t.weight, 0)), top = Math.max(...l);
    return { band, colour: channels(c => encode(l[c]! / top)), weight: top };
  }) };
}


export const GRADIENTS = {
  spectrum: { name: 'As in a rainbow', stops: [[.3, .1, 1], [0, .55, 1], [0, .9, .35], [1, .85, 0], [1, .15, 0]] },
  'blue to gold': { name: 'Blue to gold', stops: [[.05, .25, 1], [.85, .9, 1], [1, .7, .15]] },
  'teal to rose': { name: 'Teal to rose', stops: [[0, .8, .75], [.95, .95, .9], [1, .25, .45]] },
  heat: { name: 'Heat', stops: [[1, .95, .8], [1, .6, .1], [.75, .05, .05]] },
} as const satisfies Record<string, { name: string; stops: readonly Colour[] }>;
export type GradientId = keyof typeof GRADIENTS;
export function gradientPalette(ids: readonly string[], gradient: GradientId | readonly Colour[]): BandPalette {
  const stops: readonly Colour[] = typeof gradient === 'string' ? GRADIENTS[gradient].stops : gradient;
  const sorted = [...new Set(ids)].filter(b => info.has(b)).sort((a, b) => info.get(a)!.effectiveWavelengthUm - info.get(b)!.effectiveWavelengthUm);
  return { name: typeof gradient === 'string' ? GRADIENTS[gradient].name : 'Own gradient', bands: sorted.map((band, i) => {
    const x = sorted.length > 1 ? i / (sorted.length - 1) * (stops.length - 1) : (stops.length - 1) / 2, k = Math.min(stops.length - 2, Math.floor(x)), f = x - k;
    return { band, colour: stops.length > 1 ? channels(c => stops[k]![c] + f * (stops[k + 1]![c] - stops[k]![c])) : stops[0]! };
  }) };
}
