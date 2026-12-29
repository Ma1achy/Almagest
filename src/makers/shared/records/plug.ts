import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'design-records',
  name: 'Design records',
  ticket: 'design-records',
  gives: {
    records: {
      open: async () => (await import('./design/face')).recordsFace(),
    },
  },
  verbs: [{
    order: 60, name: 'records', words: 'list|show|fits|vary|lend|blend|draw|sheet [design] [more...]', inputs: 'action design? more?',
    actions: { list: [0, 1], show: [1, 1], fits: [1, 1], vary: [1, 3], lend: [3, 4], blend: [2, 4], draw: [1, 2], sheet: [1, 3] },
    help: 'List designs, or vary, lend to, blend and draw them: vary ID [seed] [0 to 1], lend ID part FROM [its part], blend ID ID [share] [seed], draw KIND [seed], sheet ID [seed] [0 to 1]',
    example: 'records vary building:alpine-loft 7 0.6', options: ['place'],
    answer: async ({ args, flags, how }) => {
      const [{ recordsAsked }, { designs }] = await Promise.all([import('./verb'), import('./design/designs')]);
      const allowed = [...how.imagined > 0 ? ['life'] : [], ...how.peoples > 0 ? ['peoples'] : []];
      const told = recordsAsked({ args: [...args], flags: { ...flags, place: [flags.place, ...allowed].filter(Boolean).join(',') } }, designs());
      return told.ok ? { ok: true, value: told.answer } : { ok: false, error: { kind: 'usage', say: told.says } };
    },
  }],
} satisfies Plug;
