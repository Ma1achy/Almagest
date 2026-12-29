import type { Plug } from '../plug/contract';

export default {
  id: 'ages',
  name: 'Ages',
  ticket: 'ages',
  verbs: [{
    name: 'ages', calculates: true, words: '[now [body]|at GYR [body]|galaxy [GYR]|seen GALAXY]', inputs: 'action', actions: { now: [0, 1], at: [1, 2], galaxy: [0, 1], seen: [1, 1] }, example: 'ages galaxy',
    help: 'How old the visited star, one of its worlds or this galaxy is, how it stands so many billion years from now, the dates of its life, and another galaxy as its light shows it here',
    answer: async ask => (await import('./verb')).agesAsked(ask),
  }],
} satisfies Plug;
