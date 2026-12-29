import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'primordial',
  name: 'First light',
  ticket: '145',
  verbs: [{
    name: 'first-light', words: '', example: 'first-light',
    flags: { moment: 'universe clock ticks' },
    help: 'Read when first light left, how far away it is in comoving Mpc, and its temperature at the eye.',
    calculates: true,
    answer: async ({ how, moment, flags }) => {
      if (flags.moment !== undefined) {
        const at = (await import('../../../universe/time/clock')).read(flags.moment);
        if (!at.ok) return { ok: false, error: { kind: 'usage', say: at.error.message } };
        moment = at.value;
      }
      return (await import('./verb')).firstLightAsked(moment, how);
    },
  }],
} satisfies Plug;
