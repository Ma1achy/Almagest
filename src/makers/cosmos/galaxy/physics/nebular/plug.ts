import type { Plug } from '../../../../../session/plug/contract';

export default {
  id: 'nebulae',
  name: 'Nebulae and gas',
  ticket: '84',
  reads: ['galaxy', 'nebulae', 'gas-levels', 'star-tree'],
  finders: [
    { names: ['planetary nebula'], read: async ask => (await import('./find')).findNebulae(ask, ['planetary']) },
    { names: ['remnant', 'supernova remnant'], read: async ask => (await import('./find')).findNebulae(ask, ['remnant']) },
    { names: ['glowing region', 'glowing nebula'], read: async ask => (await import('./find')).findNebulae(ask, ['ionised']) },
    { names: ['nebula', 'nebulae'], read: async ask => (await import('./find')).findNebulae(ask, ['planetary', 'remnant', 'ionised', 'cloud', 'reflection', 'dark']) },
    { names: ['cloud', 'dark cloud'], read: async ask => (await import('./find')).findNebulae(ask, ['cloud', 'dark']) },
  ],
  gives: {
    'gas-levels': { from: ['galaxy'], open: async take => (await import('./face')).gasLevels(take) },
    'nebula-location': { from: ['galaxy'], open: async take => (await import('./face')).nebulaPlaces(take) },
    nebulae: { from: ['galaxy'], open: async take => (await import('./face')).nebulae(take) },
  },
  fields: { open: async () => (await import('../../../../../search/field/space/gas')).gasFields },
  verbs: [{
    name: 'nebulae', calculates: true, words: 'near|at|gas|why', inputs: 'action address x? y? z? width? count?',
    actions: { why: [1, 1], near: [6, 6], at: [1, 1], gas: [5, 5] }, example: 'nebulae why 10/273/448/247/0',
    help: 'Use near GALAXY X Y Z RADIUS COUNT, at ADDRESS, or gas GALAXY X Y Z WIDTH. Lengths are in parsecs. Use why GALAXY or why REGION to trace the light to its star.',
    answer: async ask => (await import('./inspect')).inspectNebulae(ask),
  }],
} satisfies Plug;
