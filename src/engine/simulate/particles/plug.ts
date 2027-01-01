import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'world-particles',
  name: 'Particles',
  ticket: 'particles',
  reads: ['weather', 'waters', 'contact', 'small-bodies', 'crust', 'particles'],
  gives: { particles: { from: ['weather', 'waters', 'small-bodies', 'crust'],
    open: async (take, universe) => (await import('./face')).particlesFrom(take, universe.seed) } },
  verbs: [{
    order: 68, name: 'particles', words: '[inspect design [number]|levels design [metres]]', inputs: 'action? design? number?:number:count-or-m',
    actions: { inspect: [1, 2], levels: [1, 2] },
    help: 'Inspect a particle on the test ground, with thermal emission in watts by band. Read particle groups and sums at a distance in metres.',
    example: 'particles inspect snow 81234 --at 14', options: ['at'],
    answer: ask => import('./verb').then(m => m.particlesAsked(ask)),
  }],
} satisfies Plug;
