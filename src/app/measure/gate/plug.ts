import type { Plug } from '../../../session/plug/contract';
import type { MeasureRequest } from '../../../session/profile/measure';

export default {
  id: 'arrival-gate', name: 'Arrival gate', ticket: 'debug-bench',
  verbs: [{
    order: 13.5, name: 'gate', words: 'PLACE', inputs: 'destination', example: 'gate meadow --within 120', needs: 'a light picture', on: ['soft', 'chip', 'screen'],
    options: ['size', 'within', 'out', 'height', 'distance', 'lens', 'aim', 'at', 'ticks', 'spot', 'stand'],
    flags: { fly: 'flag', once: 'flag', keep: 'flag', reference: 'earlier gate JSON file made with --keep' },
    help: 'Go to a place by a cut, or with --fly along the way, for the first time and again after leaving. Read four numbers of each arrival: when the picture was first whole, the largest change of a pixel in one frame that no motion explains, the share of rays and work thrown away, and the longest task of the page, which stands still for a visitor meanwhile. Whole is judged by the same view settled. --keep puts that view into the answer, and --reference judges by it, also when this visit does not settle.',
    answer: async (ask: MeasureRequest) => ask.measure ? (await ask.measure()).gate(ask)
      : { ok: false, error: { kind: 'usage', say: 'Open a visit before measuring' } },
  }],
} satisfies Plug;
