import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'black-holes',
  name: 'Black holes',
  ticket: 'black-holes',
  reads: ['hole-records', 'ages'],
  gives: {
    'hole-records': { from: ['ages'], open: async take => (await import('./face')).holeRecordsFace(take) },
    holes: { from: ['hole-records'], open: async take => (await import('./face')).holesFace(take) },
  },
  verbs: [{
    name: 'holes', inputs: 'address?', words: '[ADDRESS]', example: 'holes 9/-7/7/-12/1',
    help: 'Read black hole masses in kilograms, gravitational radii in metres and feeding at the visit’s date.',
    calculates: true,
    answer: async ({ args, address, moment, take }) => (await import('./inspect')).holesAsked(args[0] ?? address, moment, take),
  }],
} satisfies Plug;
