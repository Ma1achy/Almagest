import type { ToolPlug as Plug } from '../../session/plug/cards';

export default {
  id: 'atlas-worlds',
  name: 'Atlas worlds met by chance',
  ticket: '196',
  causes: {
    met: { name: 'Atlas worlds met', unit: 'times the usual share', usual: 1, least: 0, most: 100, step: 1 },
  },
  doctor: ({ seed, how }) => {
    const share = how.systems?.['atlas-worlds.met'] ?? 1;
    return { of: 'atlas worlds', state: 'healthy', says: `Seed ${seed}: atlas worlds met at ${share} times the usual share.`, next: 'atlas meet' };
  },
  verbs: [{
    order: 71,
    name: 'atlas',
    calculates: true,
    words: 'list|page|on|meet [world|body]',
    inputs: 'action? more?',
    actions: { list: [0, 0], page: [1, 1], on: [0, 1], meet: [0, 1] },
    help: 'Atlas worlds: list them, read the land, life and people of one, tell which worlds of the visited system one stands on, or find a numbered system where one is met by chance. Units: K, Pa, m, m/s2.',
    example: 'atlas page ambry',
    answer: async ask => (await import('./verb')).atlasVerb(ask),
  }],
} satisfies Plug;
