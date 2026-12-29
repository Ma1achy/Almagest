import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'galaxy-laws',
  name: 'Galaxy laws',
  ticket: 'galaxy-laws',
  verbs: [{
    name: 'galaxy-laws', words: 'at|field', inputs: 'action record more...', actions: { at: [4, 4], field: [3, 4] }, example: 'galaxy-laws at milky-way 8.2 0 0',
    help: 'What a galaxy has at a place in kpc (at RECORD X Y Z), or one quantity on a slice (field RECORD QUANTITY face|edge [cells])',
    answer: async ({ args }) => {
      const { galaxyLawsAsk, sayLawsError } = await import('./fields'), answer = galaxyLawsAsk(args);
      return answer.ok ? answer : { ok: false, error: { kind: 'usage', say: sayLawsError(answer.error) } };
    },
  }],
} satisfies Plug;
