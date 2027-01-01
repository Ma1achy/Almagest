import type { Field } from '../../../search/field';
import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'light', name: 'Light', ticket: '74',
  reads: ['ages', 'holes', 'ground', 'ground-mean', 'crust', 'waters', 'weather', 'climate', 'life', 'magnetism', 'stars', 'star-life', 'peoples', 'networks', 'works', 'nebulae', 'light'],
  jobs: async () => [(await import('../../../engine/simulate/light/air-light')).airLightJobs],
  gives: {
    light: {
      from: ['ages', 'holes', 'ground', 'ground-mean', 'crust', 'waters', 'weather', 'climate', 'life', 'magnetism', 'stars', 'star-life', 'peoples', 'networks', 'works', 'nebulae'],
      open: async (take, universe) => (await import('../../../engine/simulate/light/face')).datedLight(take, universe),
    },
  },
  fields: { science: 'physics', open: async (): Promise<readonly Field[]> => [
    ...(await import('../../../search/field/space/light')).spectrumFields,
    { id: 'ground.lamps.visible', name: 'Arriving visible light', unit: 'W/m²', scale: 'ground', shape: 'ground',
      family: 'physics', colour: 'powers of ten', range: 'sample', finest: 'one ground cell', cost: 'one visible band',
      state: 'used', source: 'Dated light paths through air', reads: [], faces: ['light', 'ground'],
      from: async (asked, take) => (await import('./inspect/field')).arrivingField(asked, take) },
    { ...(await import('./feeds/inspect')).GLOW_FIELD_SPEC,
      reads: [], faces: ['light', 'ground', 'crust', 'weather', 'life', 'magnetism'],
      from: async (asked, take) => (await import('./inspect/field')).glowField(asked, take) },
  ] },
  views: [
    { id: 'spectrum', label: 'Spectrum', sentence: 'Power and strongest contribution in each band.', scale: 'Watts' },
    { id: 'sources', label: 'Light sources', sentence: 'Light reaching this place in each band.', scale: 'Watts per square metre' },
    { id: 'glow-sources', label: 'Glowing sources', sentence: 'Emissive flux in watts per square metre from warm surfaces, volumes and excited matter.', scale: 'Watts per square metre' },
  ],
  world: { open: async host => (await import('../../../engine/render/light/sky/spectrum')).spectrumView(host) },
  doctor: (ask, take) => ask.address === null
    ? { of: 'light target', state: 'late', says: 'No place selected for the spectrum.', next: 'spectrum at sky' }
    : take
      ? import('./inspect/glow-verb').then(m => m.lightDoctor(ask, take))
      : { of: 'light target', state: 'healthy', says: 'Spectrum target is ' + (ask.address || 'the sky'), next: 'spectrum doctor ' + (ask.address || 'sky') },
  verbs: [{
    name: 'spectrum', calculates: true, words: 'at|why|doctor|takes|sources|lamps|legend|filters|composite|twelve|pointer [ADDRESS]', inputs: 'action address?',
    actions: { at: [0, 1], why: [0, 1], doctor: [0, 1], takes: [0, 1], sources: [0, 1], lamps: [0, 1], legend: [0, 0], filters: [0, 0], composite: [0, 1], twelve: [0, 1], pointer: [0, 1] },
    flags: {
      direction: 'radial direction x,y,z in the local frame',
      height: 'metres above the reference sphere, or from the galaxy centre for gas',
      cell: 'sample width in metres', pixel: 'pixel width in radians',
      normal: 'surface normal x,y,z, radial if omitted', eye: 'direction to eye x,y,z, radial if omitted',
      asymmetry: 'scattering asymmetry between -1 and 1, zero for Rayleigh',
      patches: 'ground or canopy addresses on this body, separated by commas',
      from: 'additional lamp sources separated by commas from networks, works, weather, life, fire or gas',
      band: 'band names separated by commas or a range in um, Hz or eV',
      filter: 'instrument filters separated by commas',
      palette: 'one six-digit sRGB colour per filter, separated by commas',
    },
    checks: [
      { holds: ({ args, flags }) => !['direction', 'height', 'cell', 'pixel', 'normal', 'eye', 'asymmetry', 'from', 'patches'].some(k => k in flags)
          || ['lamps', 'why', 'doctor'].includes(args[0]!) && !!flags.pixel && !flags.filter,
        say: 'Use lamp flags with lamps, why or doctor, --pixel in radians and a band.' },
      { holds: ({ flags }) => !(flags.band && flags.filter), say: 'Choose either --band or --filter.' },
      { holds: ({ args, flags }) => !flags.palette || !!flags.filter && args[0] === 'composite', say: 'Use --palette with composite and --filter.' },
    ],
    example: 'spectrum at sky --band microwave',
    help: 'Read power in watts, its causes, absorption shares or arriving sources in W/m² at a place and date. For lamps, why or doctor give --direction x,y,z --height m --cell m --pixel rad. Use sky for one square metre of background. Composite takes three bands in RGB order or filters with a palette.',
    answer: async ask => (await import('./inspect')).askLightVerb(ask),
  }, {
    name: 'glow', calculates: true, words: 'at|why|overlay|doctor [ADDRESS]', inputs: 'action address?',
    actions: { at: [0, 1], why: [0, 1], overlay: [0, 1], doctor: [0, 1] },
    flags: {
      direction: 'radial direction x,y,z in the local frame',
      height: 'metres above the reference sphere',
      cell: 'sample width in metres',
      band: 'band name or range in um, Hz or eV, visible if omitted',
      from: 'emitter feeds separated by commas from networks, works, weather, life, fire or gas',
      space: '1 to include hot system bodies and brown dwarfs',
      cave: '1 for cave habitat glow',
      disturbance: 'water disturbance from 0 to 1 for glowing sea',
    },
    example: 'glow why 10/273/448/247/0>11/0/0/0/39>A1 --direction 1,0,0 --cell 1000 --band visible',
    help: 'Inspect local emitting sources in watts, colour, flux in W/m² and what they light, or audit hot things above 700 K.',
    answer: async ask => (await import('./inspect/glow-verb')).askLiveGlowVerb(ask),
  }] as const,
} satisfies Plug;
