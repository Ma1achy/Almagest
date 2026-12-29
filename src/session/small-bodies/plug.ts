import type { Plug } from '../plug/contract';

export default {
  id: 'small-bodies',
  name: 'Small bodies',
  ticket: 'small-bodies',
  fields: { open: () => import('../../search/field/space/small').then(m => m.smallBodyFields) },
  verbs: [{
    name: 'belts', calculates: true, words: '[BELT INDEX]', inputs: 'belt? index?:integer', example: 'belts', needs: 'a visited star (go star)',
    help: 'Say what the belts, rings and comets here hold, or one member of a belt',
    answer: ask => import('./ask').then(m => m.beltsAsked(ask)),
  }],
} satisfies Plug;
