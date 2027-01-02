import type { Take } from '../../../../../universe/address/faces';
import type { ToolPlug as Plug } from '../../../../../session/plug/cards';

export default {
  id: 'star-tree',
  name: 'Stars and clusters',
  ticket: '8',
  reads: ['galaxy', 'star-tree'],
  finders: [
    { names: ['cluster', 'star cluster'], read: async ask => (await import('./starfield/tree/find')).findClusters(ask) },
  ],
  gives: {
    'star-tree': { from: ['galaxy'], open: async (take, universe) => {
      const { catalogueField } = await import('../../../../../search/distance/tree');
      return (await import('./starfield/tree/face')).treeOfStars(take, universe, catalogueField);
    } },
    'star-around': { from: ['star-tree'], open: async (take, universe) => (await import('../../../../../search/distance/around')).starAround(take, universe) },
  },
  fields: { open: async () => [(await import('./starfield/tree/field')).catalogueLight] },
  doctor: ({ address, seed, moment }, take?: Take) => {
    if (!Number.isSafeInteger(seed)) return { of: 'star tree', state: 'fails', says: 'Choose a whole universe seed.' };
    if (!address) return;
    if (address.trim() !== address) return { of: 'star tree', state: 'fails', says: 'Remove spaces around the stellar address.' };
    if (take && address.includes('>')) return import('./starfield/tree/agreement').then(async ({ checkStar }) => {
      const answer = await checkStar({ address, moment }, take);
      const next = 'star-tree why ' + address;
      return answer.ok
        ? { of: 'star tree', state: 'healthy' as const, says: 'The address and nearby stars agree.', next }
        : { of: 'star tree', state: 'fails' as const, says: answer.error.kind === 'outside-law' ? answer.error.says : answer.error.kind, next };
    });
    return { of: 'star tree', state: 'healthy', says: 'The seed and address are set for a stellar census.', next: 'star-tree sum ' + address };
  },
  verbs: [{
    name: 'star-tree', calculates: true, words: 'sum|cell|block|near|clusters|regions|at|why|drifter', inputs: 'action address x? y? z? radius? count?',
    actions: {
      cell: [5, 5], sum: [1, 1], block: [5, 5], near: [6, 6], clusters: [6, 6], regions: [6, 6], at: [1, 1], why: [1, 1], drifter: [1, 1],
    },
    example: 'star-tree near 10/273/448/247/0 0 0 0 10 5',
    help: 'Use cell GALAXY X Y Z WIDTH in parsecs for stars, solar masses and red light per cubic parsec including stars over one billion years old, ' +
      'sum GALAXY or block GALAXY LEVEL X Y Z for count, solar masses and solar r-band light, near, clusters or regions GALAXY X Y Z RADIUS COUNT in parsecs, ' +
      'at or drifter ADDRESS for one object, or why ADDRESS to check its rank, position, mass, age and red light.',
    answer: async ask => (await import('./starfield/tree/inspect')).inspectStars(ask),
  }],
} satisfies Plug;
