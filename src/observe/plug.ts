import type { ToolPlug as Plug } from '../session/plug/cards';

export default {
  id: 'instruments', name: 'Instruments', ticket: '78',
  reads: ['light', 'instruments'],
  gives: { instruments: { from: ['light'], open: async take => (await import('./instruments')).instrumentFace(take) } },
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
    name: 'observe', calculates: true, words: 'gear|counts|exposure', inputs: 'action observer? target? gear? seconds?:number:s',
    actions: { gear: [0, 0], counts: [4, 4], exposure: [4, 4] },
    flags: {
      'observe-up': 'outward surface vector x,y,z', 'observe-height': 'height in metres', 'observe-cell': 'surface cell size in metres',
      'observe-aperture': 'pixels:source-share:peak-share for each detector channel, separated by commas',
      'observe-detector-c': 'detector temperature in degrees Celsius',
    },
    example: 'observe gear',
    help: 'List instruments, or give an observer address, comma-separated target addresses and instruments, and seconds. For a surface exposure give an outward vector and cell size. Counts assume the entire source fits on the detector. Exposure uses a supplied detector aperture and directional sky light.',
    answer: async ask => (await import('./verb')).observeVerb(ask),
  }],
} satisfies Plug;
