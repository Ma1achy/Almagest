import type { Plug } from '../../session/plug/contract';

export default {
  id: 'system-formation',
  name: 'System formation',
  ticket: 'system-births',
  reads: ['ages'],
  gives: {
    births: {
      from: ['ages'],
      open: async (take, universe) => {
        const { birthAt } = await import('./answer');
        return { of: asked => birthAt(take, universe, asked) };
      },
    },
  },
} satisfies Plug;
