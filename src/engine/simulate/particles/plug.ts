import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'world-particles',
  name: 'Particles',
  ticket: 'particles',
  reads: ['weather', 'waters', 'contact', 'small-bodies', 'crust', 'particles'],
  gives: { particles: { from: ['weather', 'waters', 'small-bodies', 'crust'],
    open: async (take, universe) => (await import('./face')).particlesFrom(take, universe.seed) } },
  verbs: [{
    order: 41, name: 'particles', words: '[inspect design [number]|levels design [metres]]', inputs: 'action? design? number?:number:count-or-m',
    actions: { inspect: [1, 2], levels: [1, 2] },
    help: 'Where one particle of a design is and why, or how its groups and sums stand at a distance, on a test ground',
    example: 'particles inspect snow 81234 --at 14', options: ['at'],
    answer: ask => import('./verb').then(m => m.particlesAsked(ask)),
  }],
} satisfies Plug;
