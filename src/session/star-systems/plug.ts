import type { Plug } from '../plug/contract';

export default {
  id: 'star-systems',
  name: 'Star systems',
  ticket: 'system-births',
  fields: {
    open: async () => {
      const [{ systemFields }, { discFields }] = await Promise.all([import('../../search/field-system'), import('../../search/field-disc')]);
      return [...systemFields, ...discFields];
    },
  },
  verbs: [{
    name: 'near', words: '[kind]', help: 'Find nearby bodies by surface distance',
    example: 'near', needs: 'a visited star (go star)', options: ['kind', 'distance'], photographExample: 'near --distance 100000000',
    answer: async ({ bodies }) => bodies
      ? { ok: true, value: bodies.map(({ id, name, kind }) => ({ id, name, kind })) }
      : { ok: false, error: { kind: 'usage', say: 'Visit a star first with go star' } },
  }],
} satisfies Plug;
