import type { ToolPlug as Plug } from '../../session/plug/cards';
import type {} from './gives';

export default {
  id: 'journeys',
  name: 'Journeys',
  ticket: '71, 209',
  reads: ['journeys', 'births', 'ground'],
  gives: { journeys: { from: ['births', 'ground'], open: async (take, { how }) => (await import('./face')).journeyFace(take, how.imagined > 0) } },
  doctor: () => ({ of: 'journey playback', state: 'late', says: 'Camera playback not in yet' }),
  verbs: [{
    name: 'journey', words: 'plan|at|arc|ride FROM TO', inputs: 'action from:place-key to:place-key',
    actions: { plan: [2, 2], at: [2, 2], arc: [2, 2], ride: [2, 2] },
    flags: { land: 'flag', mode: 'coast, burn or warp', push: 'proper acceleration in m/s²', duration: 'warp duration in seconds', at: 'universe clock steps', depart: 'departure clock steps', most: 'arc point budget' },
    help: 'Plan a journey, sample the two clocks, read the course or ride to a moment in it',
    example: 'journey plan 10/273/448/247/0>8/12/3/0/17>A1 10/273/448/247/0>8/12/3/0/17>A2 --land',
    answer: ask => import('./verb').then(({ journeyVerb }) => journeyVerb(ask)),
  }],
} satisfies Plug;
