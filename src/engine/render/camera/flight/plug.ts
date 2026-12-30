import type { ToolPlug as Plug } from '../../../../session/plug/cards';

export default {
  id: 'long-lens',
  name: 'Long lens',
  ticket: '221',
  reads: ['ages', 'star-tree'],
  causes: {
    glass: { name: 'Glass limit', unit: 'share', usual: 1, least: 0, most: 1, step: 0.05 },
  },
  fields: {
    open: async () => [(await import('./lens/field')).neededApertureField],
  },
  views: [
    { id: 'stretches', label: 'Long lens stretches', sentence: 'Show the locked target reticle, angular scale and ray stretches.', flat: true },
  ],
  world: {
    under: ['stars'],
    open: async () => (await import('./lens/overlay')).longLensOverlay(),
  },
  doctor: (ask, take) => import('./lens/inspect').then(m => m.longLensDoctor(ask, take)),
  verbs: [{
    name: 'long-lens',
    words: 'read|lock ADDRESS|zoom FACTOR|pan DX DY|glass PRESET [APERTURE_M]|cone ADDRESS [FIELD_RAD]|why ADDRESS [FIELD_RAD]',
    inputs: 'action target? value?',
    actions: { read: [0, 0], lock: [1, 1], zoom: [1, 1], pan: [2, 2], glass: [1, 2], cone: [1, 2], why: [1, 2] },
    example: 'long-lens why 10/273/448/247/0>8/12/3/0/17',
    flags: {
      field: 'field of view in radians',
      wavelength: 'observing wavelength in micrometres',
      aperture: 'aperture or baseline diameter in metres',
      seeing: 'atmospheric seeing FWHM in arcseconds',
      from: 'observer address or x,y,z in parsecs',
      feature: 'target feature size in metres',
      'light-time': 'flag',
    },
    help: 'Lock onto a target in nested frames, zoom in log field without leaving the spot, pan by pixels, set the glass limit, walk stars by angular cone, or inspect why a target resolves.',
    answer: async ask => (await import('./lens/inspect')).longLensVerb(ask),
  }],
} satisfies Plug;
