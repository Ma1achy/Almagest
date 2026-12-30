import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'surface-marks',
  name: 'Surface marks',
  ticket: 'debug-views',
  reads: ['sound', 'contact'],
  world: { under: ['ground'], when: {}, open: async host => (await import('./surface-views.dev')).surfaceViews(host) },
  views: [
    { id: 'sound-sources', aliases: ['sound-sources'], label: 'Sound sources', sentence: 'Mark addressed sound sources on the nearest ground page.',
      flat: true, marks: { fromWorld: true, surfaceFace: 'sound', layers: ['marks'] } },
    { id: 'contacts', aliases: ['contacts'], label: 'Ground contacts', sentence: 'Trace the eye ray to the nearest ground page and mark the first contact.',
      flat: true, marks: { fromWorld: true, surfaceFace: 'contact', layers: ['lines', 'marks'] } },
  ],
} satisfies Plug;
