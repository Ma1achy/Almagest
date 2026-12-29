import type { Plug } from '../../session/plug/contract';

export default {
  id: 'world-sound',
  name: 'Physical sound',
  ticket: 'sound',
  reads: ['sound', 'contact', 'weather', 'waters', 'happenings', 'substances', 'ground', 'life', 'peoples', 'vehicles'],
  gives: { sound: {
    from: ['contact', 'weather', 'waters', 'happenings', 'substances', 'ground', 'life', 'peoples', 'vehicles'],
    open: async (take, { seed }) => (await import('./addressed')).openSound(take, seed),
  } },
  verbs: [{
    order: 38, name: 'sound', words: 'list|explain NAME|hear NAME|far CROWD|vary NAME|blend NAME NAME|room|ears NAME|live NAME|now|quiet|sources ADDRESS DX DY DZ HEIGHT CELL AREA RADIUS REACH',
    actions: { list: [0, 0], explain: [1, 1], hear: [1, 1], far: [1, 1], vary: [1, 1], blend: [2, 2], room: [0, 0], ears: [1, 1], live: [1, 1], now: [0, 0], quiet: [0, 0], sources: [9, 9] },
    help: 'What things sound like, by their causes and materials: numbers, loudness by band and a WAV file; ears, live: two ears in the room',
    example: 'sound hear footstep --stuff ground=snow', photographExample: 'sound hear footstep --stuff ground=snow --change weightKg=80',
    options: ['at', 'seconds', 'change', 'medium', 'pull', 'stuff', 'wet', 'number', 'many'],
    answer: ask => ask.args[0] === 'sources' ? import('./source-verb').then(module => module.soundSourceVerb(ask)) : ask.page!('sound'),
  }],
} satisfies Plug;
