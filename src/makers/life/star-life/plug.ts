import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'star-life',
  name: 'Star life',
  ticket: 'star-life',
  onlyWith: 'imagined',
  reads: ['ages', 'magnetism', 'star-tree', 'changes', 'star-life'],
  gives: {
    'star-life': {
      from: ['ages', 'magnetism', 'star-tree', 'changes'],
      open: async (take, universe) => (await import('./catalogue-face')).catalogueStarLife(take, universe),
    },
  },
  fields: { science: 'life', open: async () => (await import('./fields')).starLifeFields },
  verbs: [{
    name: 'star-life', words: 'star|particle|inspect [ADDRESS]', inputs: 'action address?', actions: { star: [0, 0], particle: [0, 0], inspect: [0, 1] }, example: 'star-life particle',
    help: 'Read the cell design, check whether Astrophage could live here, or inspect an outbreak at the clock date. Outbreaks require imagined life.',
    answer: async ({ args: [action, target], system, how, take, address, moment }) => {
      if (action === 'particle') return { ok: true, value: (await import('./flight/particles')).ASTROPHAGE_PARTICLE };
      if (action === 'inspect') {
        const at = target ?? address;
        if (!at) return { ok: false, error: { kind: 'usage', say: 'Give a star address or use go star' } };
        return (await import('./inspect')).inspectStarLife(take, at, moment);
      }
      if (!system) return { ok: false, error: { kind: 'usage', say: 'No star here. Use go star' } };
      const [{ starHostFromSystem }, { starLifeOfStar }] = await Promise.all([import('./spread/host'), import('./verb')]), star = starHostFromSystem(system);
      return star ? { ok: true, value: starLifeOfStar(star, how) }
        : { ok: false, error: { kind: 'usage', say: 'The main star here is dead or is a black hole' } };
    },
  }],
} satisfies Plug;
