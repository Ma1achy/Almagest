import type { StarNote } from '../../search/distance/notes';
import type { PastNote } from '../../universe/ages/told';
import type { HostsNote } from '../../universe/catalogue/told';
import type { Plug } from '../plug/contract';

export default {
  id: 'ages',
  name: 'Ages',
  ticket: 'ages',
  reads: ['ages'],
  jobs: {
    topics: ['catalogue star', 'galaxy hosts', 'past of a system'],
    open: async () => [],
    news: async (topic, value) => {
      if (topic === 'catalogue star') { (await import('../../search/distance/notes')).rememberStar(value as StarNote); return; }
      if (topic === 'past of a system') { (await import('../../universe/ages/told')).takePast(value as PastNote); return; }
      (await import('../../universe/catalogue/told')).takeHosts(value as HostsNote);
    },
  },
  gives: {
    ages: { open: async (_take, universe) => (await import('./catalogue')).catalogueAges(universe) },
  },
  verbs: [{
    name: 'ages', calculates: true, words: '[now [BODY]|at GYR [BODY]|place ADDRESS|universe|galaxy [GYR]|seen GALAXY]',
    inputs: 'action', actions: { now: [0, 1], at: [1, 2], place: [1, 1], universe: [0, 0], galaxy: [0, 1], seen: [1, 1] }, example: 'ages place 9/-7/7/-12/1',
    flags: { moment: 'universe clock ticks for place or universe', mode: 'everywhere, light-running or light-stopped for seen', stopped: 'universe clock ticks where light stopped' },
    help: 'Read the age of a star, world or galaxy at the clock or some billion years from now. Read another galaxy by the light that reaches here.',
    answer: async ask => (await import('./verb')).agesAsked(ask),
  }],
} satisfies Plug;
