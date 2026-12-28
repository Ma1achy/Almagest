import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'star-life',
  name: 'Star life',
  ticket: 'star-life',
  verbs: [{
    name: 'star-life', words: 'star|particle', inputs: 'action', actions: { star: [0, 0], particle: [0, 0] }, example: 'star-life particle',
    help: 'Whether the star here can have Astrophage, why, and how it would go on after one cell landed, or the one record of a cell. Off unless imagined life is on',
    answer: async ({ args: [action], system, how }) => {
      if (action === 'particle') return { ok: true, value: (await import('./flight/particles')).ASTROPHAGE_PARTICLE };
      if (!system) return { ok: false, error: { kind: 'usage', say: 'No star here. Use go star' } };
      const [{ starHostFromSystem }, { starLifeOfStar }] = await Promise.all([import('./spread/host'), import('./verb')]), star = starHostFromSystem(system);
      return star ? { ok: true, value: starLifeOfStar(star, how) }
        : { ok: false, error: { kind: 'usage', say: 'The main star here is dead or is a black hole' } };
    },
  }],
} satisfies Plug;
