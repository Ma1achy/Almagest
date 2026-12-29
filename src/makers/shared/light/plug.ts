import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'light', name: 'Light', ticket: '74',
  reads: ['ages', 'holes', 'light'],
  gives: { light: { from: ['ages', 'holes'], open: async (take, universe) => (await import('./sources/open')).openLight(take, universe) } },
  fields: { science: 'physics', open: async () => (await import('../../../search/field/space/light')).spectrumFields },
  views: [
    { id: 'spectrum', label: 'Spectrum', sentence: 'Power and strongest contribution in each band.', scale: 'Watts' },
    { id: 'sources', label: 'Light sources', sentence: 'Light reaching this place in each band.', scale: 'Watts per square metre' },
  ],
  world: { open: async host => (await import('../../../engine/render/light/sky/spectrum')).spectrumView(host) },
  doctor: ({ address }) => address === null
    ? { of: 'light target', state: 'late', says: 'No place selected for the spectrum.', next: 'spectrum at sky' }
    : { of: 'light target', state: 'healthy', says: 'Spectrum target is ' + (address || 'the sky'), next: 'spectrum doctor ' + (address || 'sky') },
  verbs: [{
    name: 'spectrum', calculates: true, words: 'at|why|doctor|takes|sources|legend|filters|composite|twelve|pointer [ADDRESS]', inputs: 'action address?',
    actions: { at: [0, 1], why: [0, 1], doctor: [0, 1], takes: [0, 1], sources: [0, 1], legend: [0, 0], filters: [0, 0], composite: [0, 1], twelve: [0, 1], pointer: [0, 1] },
    flags: {
      band: 'band names separated by commas or a range in um, Hz or eV',
      filter: 'instrument filters separated by commas',
      palette: 'one six-digit sRGB colour per filter, separated by commas',
    },
    checks: [
      { holds: ({ flags }) => !(flags.band && flags.filter), say: 'Choose either --band or --filter.' },
      { holds: ({ args, flags }) => !flags.palette || !!flags.filter && args[0] === 'composite', say: 'Use --palette with composite and --filter.' },
    ],
    example: 'spectrum at sky --band microwave',
    help: 'Read power in watts, its causes, absorption shares or arriving sources in W/m² at a place and date. Use sky for one square metre of background. Composite takes three bands in RGB order or filters with a palette.',
    answer: async ask => (await import('./inspect')).askLightVerb(ask),
  }],
} satisfies Plug;
