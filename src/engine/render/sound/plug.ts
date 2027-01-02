import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'senses',
  name: 'Echo, warmth and laser',
  ticket: 'senses',
  reads: ['senses', 'contact', 'sound', 'light'],
  gives: { senses: {
    from: ['contact', 'sound', 'light'],
    open: async take => (await import('../camera/senses/addressed')).openSenses(take),
  } },
  verbs: [{
    name: 'sense', words: 'laser|echo|warmth ADDRESS X Y Z DX DY DZ REACH CELL HEIGHT [DX DY DZ ...]',
    actions: { laser: [10], echo: [10], warmth: [10] },
    help: 'Read a ray from a body-centred position in metres. Give the direction, reach, cell size and height in metres. Add more directions to scan.',
    example: 'sense laser 10/273/448/247/0>11/0/0/0/39>A1 0 0 6000010 0 0 -1 100 1 10',
    calculates: true,
    answer: ask => import('../camera/senses/verb').then(module => module.senseVerb(ask)),
  }],
} satisfies Plug;
