import type { ToolPlug as Plug } from '../../plug/cards';

export default {
  id: 'small-and-dark',
  name: 'Small and dark things',
  ticket: 'small-bodies',
  reads: ['ages', 'small-bodies'],
  fields: { open: async () => (await import('./field')).ringEdgeFields },
  doctor: ({ address, seed, how, moment }, take) => {
    if (!address || !take || !/>thing (ring )?\d+$/.test(address)) return;
    return import('./doctor').then(m => m.checkSmall({ address, seed, how, moment, take }));
  },
  verbs: [{
    name: 'small', calculates: true, words: 'list|find|at|why [NAME or ADDRESS]', inputs: 'action name? more? more? more? more?',
    actions: { list: [0, 1], find: [1, 6], at: [1, 6], why: [1, 6] }, example: 'small list 10/273/448/247/0>11/0/0/0/39',
    help: 'Free worlds, comets, belt blocks and ring pieces of the visited star. Names: a comet\'s own, BELT NUMBER, PLANET ring NUMBER, Wanderer WORD; numbers count from 1, the largest first. Lengths in m, masses in kg, gravity in m/s2, distances in au and pc. Finding marks and never moves.',
    answer: async ask => (await import('./ask')).askSmall(ask),
  }],
} satisfies Plug;
