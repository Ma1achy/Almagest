import type { ToolPlug as Plug } from '../session/plug/cards';

export default {
  id: 'instruments', name: 'Instruments', ticket: '78',
  reads: ['light', 'lens', 'star-tree', 'weather', 'instruments'],
  gives: { instruments: { from: ['light', 'weather', 'star-tree', 'lens'], open: async take => (await import('./instruments')).instrumentFace(take) } },
  fields: { science: 'physics', open: async () => [
    { id: 'planet.seeing', name: 'Astronomical seeing', unit: 'arcsec', scale: 'planet', shape: 'globe',
      family: 'physics', colour: 'linear', range: [0.3, 6], finest: 'weather column', cost: 'one weather sample',
      state: 'used', source: 'Elevation, wind shear and convection from weather', reads: [], faces: ['weather'],
      from: async (asked, take) => (await import('./field')).seeingField(asked, take) },
    { id: 'planet.skyBrightness', name: 'Zenith sky brightness', unit: 'mag/arcsec²', scale: 'planet', shape: 'globe',
      family: 'physics', colour: 'linear', range: [6, 22.5], finest: 'weather column', cost: 'one sky sample',
      state: 'used', source: 'Directional twilight, airglow, zodiacal and cloud model', reads: [], faces: ['weather'],
      from: async (asked, take) => (await import('./field')).skyBrightnessField(asked, take) },
  ] },
  world: { when: {}, open: async host => (await import('./sky/view.dev')).observingSkyView(host) },
  views: [
    { id: 'observing-sky', label: 'Observing sky', sentence: 'Directional sky brightness and seeing above the telescope.', scale: 'mag/arcsec²' },
  ],
  async doctor({ address, moment }, take) {
    if (!address || !take) return { of: 'Instrument light', state: 'late', says: 'Choose an observing address.', next: 'observe gear' };
    const light = await take('light');
    if (!light.ok) return { of: 'Instrument light', state: 'late', says: `Light at this address is unavailable (${light.error.kind}).` };
    const at = await light.value.of({ address, moment });
    if (!at.ok) return { of: 'Instrument light', state: 'late', says: `Light at this address is unavailable (${at.error.kind}).` };
    return at.value.backgroundWm2Sr
      ? { of: 'Instrument light', state: 'healthy', says: 'Directional sky light is available for exposure.' }
      : { of: 'Instrument light', state: 'late', says: 'Directional sky light is not in yet. Ask for direct source counts.', next: 'observe gear' };
  },
  verbs: [{
    name: 'observe', calculates: true, words: 'gear|presets|counts|exposure|sky|weather|plan|capture', inputs: 'action observer? target? gear? seconds?:number:s',
    actions: { gear: [0, 0], presets: [0, 0], counts: [4, 4], exposure: [4, 4], sky: [0, 3], weather: [0, 1], plan: [0, 3], capture: [0, 2] },
    flags: {
      'observe-up': 'outward surface vector x,y,z', 'observe-height': 'height in metres', 'observe-cell': 'surface cell size in metres',
      'observe-aperture': 'pixels:source-share:peak-share for each detector channel, separated by commas',
      'observe-detector-c': 'detector temperature in degrees Celsius',
      'observe-sun-alt': 'sun altitude in degrees for sky and planner queries',
    },
    example: 'observe gear',
    help: 'List instruments and presets, compute counts and exposures, query directional sky brightness or weather above the telescope, plan observations, or run processor capture on a calibrated field.',
    answer: async ask => (await import('./verb')).observeVerb(ask),
  }],
} satisfies Plug;
