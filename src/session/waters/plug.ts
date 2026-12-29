import type { Plug } from '../plug/contract';

export default {
  id: 'waters',
  name: 'Seas and standing water',
  ticket: 'waters',
  fields: { open: () => import('../../search/field/world/waters').then(m => m.waterFields) },
  verbs: [{
    name: 'water', calculates: true, words: 'worlds|at|tides|waves|depth|float|harbour BODY LAT LON|cut BODY LAT LON LAT LON|debug BODY level|flow|depth|waves|tides|ice|zones|budget BODY|balance BODY [PLACES]',
    inputs: 'action? body? first? second? third? fourth?', example: 'water worlds', needs: 'a visited star (go star)', options: ['at', 'change', 'height', 'distance'],
    actions: { worlds: [0, 0], at: [1, 3], tides: [1, 3], waves: [1, 3], depth: [1, 3], float: [1, 3], harbour: [1, 3], cut: [1, 5], debug: [1, 2], budget: [1, 1], balance: [1, 2] },
    help: 'The water of a world of the visited star: level, depth, flow, tide, waves, layers, a cut through the sea, flat debug pictures and whether the currents keep their water',
    answer: ({ args, flags, system, moment }) => import('./ask').then(m => m.waterAsked(system, moment, args, flags)),
  }],
} satisfies Plug;
