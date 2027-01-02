import type { Plug } from '../plug/contract';

export default {
  id: 'star-systems',
  name: 'Star systems',
  ticket: 'system-births',
  reads: ['ages', 'births', 'world-land', 'magnetism', 'small-bodies', 'star-tree'],
  world: { open: async host => (await import('./births/formation-view')).formationView(host) },
  views: [
    { id: 'formation', label: 'System formation', sentence: 'Draw the cloud and disc records at their date.', bare: true, flat: true },
    { id: 'debris', label: 'Ring and belt pieces', sentence: 'Mark resolved pieces and show the direction and gas survival length of comet tails.', bare: true, flat: true },
  ],
  fields: {
    open: async () => {
      const [{ systemFields }, { discFields }, { starFields }] = await Promise.all([
        import('../../search/field/space/system'),
        import('../../search/field/space/disc'),
        import('../../search/field/space/star'),
      ]);
      return [...systemFields, ...discFields, ...starFields];
    },
  },
  verbs: [{
    name: 'near', words: '[kind]', help: 'Find nearby bodies by surface distance',
    example: 'near', needs: 'a visited star (go star)', options: ['kind', 'distance'], photographExample: 'near --distance 100000000',
    answer: async ({ bodies }) => bodies
      ? { ok: true, value: bodies.map(({ id, name, kind }) => ({ id, name, kind })) }
      : { ok: false, error: { kind: 'usage', say: 'Visit a star first with go star' } },
  }, {
    name: 'births', words: '[at|timeline|disc|rings|double|company|drifter|levels|why|picture] [address]', inputs: 'action? more?',
    help: 'How the visited system came to be, at the clock or at --ageMyr: cloud, disc, growing and thrown-out worlds, rings, pairs, moons. double takes masses in Earths, distance in km, star in suns and orbit in AU',
    example: 'births why system:79', options: ['at'], flags: { ageMyr: 'millions of years after the system began' },
    actions: { at: [0, 1], timeline: [0, 1], disc: [0, 1], rings: [0, 2], double: [0, 8], company: [0, 1], drifter: [0, 5], levels: [0, 2], why: [0, 1], picture: [0, 1] },
    answer: async ask => {
      const { args, flags, how, moment, system } = ask;
      if (args[0] === 'picture') return (await import('./births/picture-verb')).systemPicture(ask);
      const { answerBirths } = await import('../../engine/simulate/births/verb');
      const told = answerBirths({ args, flags, how, moment, address: system?.spec ?? null });
      return told.ok ? told : { ok: false, error: { kind: 'usage', say: told.error.say } };
    },
  }],
} satisfies Plug;
