import type { Plug } from '../plug/contract';

export default {
  id: 'small-bodies',
  name: 'Small bodies',
  ticket: 'small-bodies',
  fields: { open: () => import('../../search/field/space/small').then(m => m.smallBodyFields) },
  verbs: [{
    name: 'belts', calculates: true, words: '[BELT INDEX]', inputs: 'belt? index?:integer', example: 'belts', needs: 'a visited star (go star)',
    help: 'List belts, rings and comets. Give a belt and index or use --ring BODY --number INDEX for one piece. Use --eyeM X,Y,Z to find nearby pieces.',
    options: ['number'],
    flags: { ring: 'body id of a ringed world', eyeM: 'x,y,z in system metres' },
    answer: ask => import('./ask').then(m => m.beltsAsked(ask)),
  }],
} satisfies Plug;
