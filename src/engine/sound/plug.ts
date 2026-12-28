import type { Plug } from '../../session/plug/contract';

export default {
  id: 'world-sound',
  name: 'Physical sound',
  ticket: 'sound',
  verbs: [{
    order: 38, name: 'sound', words: 'list|explain NAME|hear NAME|far CROWD|vary NAME|blend NAME NAME|room|ears NAME|live NAME|now|quiet',
    actions: { list: [0, 0], explain: [1, 1], hear: [1, 1], far: [1, 1], vary: [1, 1], blend: [2, 2], room: [0, 0], ears: [1, 1], live: [1, 1], now: [0, 0], quiet: [0, 0] },
    help: 'What things sound like, by their causes and materials: numbers, loudness by band and a WAV file; ears, live: two ears in the room',
    example: 'sound hear footstep --stuff ground=snow', photographExample: 'sound hear footstep --stuff ground=snow --change weightKg=80',
    options: ['at', 'seconds', 'change', 'medium', 'pull', 'stuff', 'wet', 'number', 'many'],
    answer: ({ page }) => page!('sound'),
  }],
} satisfies Plug;
