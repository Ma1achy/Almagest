import type { Plug } from '../../session/plug/contract';
import type { MeasureRequest } from '../../session/profile/measure';

export default {
  id: 'screen-film', name: 'Screen film', ticket: 'debug-film',
  verbs: [{
    order: 49, name: 'record', on: ['screen'], options: ['seconds', 'out'], flags: { route: 'journey, whole or a JSON list of hand commands', 'owner-agreed': 'flag' },
    example: 'record --seconds 5 --owner-agreed', needs: 'the owner’s agreement and an unlocked screen with stamp=1',
    help: 'Record the real window with its clock and check the film against the page. Use --owner-agreed only with permission. --out names a new folder.',
    answer: async (ask: MeasureRequest) => ask.measure ? (await ask.measure()).record(ask)
      : { ok: false, error: { kind: 'usage', say: 'Open a visit before measuring' } },
  }],
} satisfies Plug;
