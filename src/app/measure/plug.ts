import type { Plug } from '../../session/plug/contract';

export default {
  id: 'screen-film', name: 'Screen film', ticket: 'debug-film',
  verbs: [{
    order: 49, name: 'record', on: ['screen'], options: ['seconds', 'out'], flags: { route: 'journey, whole or a JSON list of hand commands', 'owner-agreed': 'flag' },
    example: 'record --seconds 5 --owner-agreed', needs: 'the owner’s agreement and an unlocked screen with stamp=1',
    help: 'Record the real window with its clock and check the film against the page. Use --owner-agreed only with permission. --out names a new folder.',
    answer: ({ page }) => page!('record'),
  }],
} satisfies Plug;
