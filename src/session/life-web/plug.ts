import type { Plug } from '../plug/contract';

export default {
  id: 'life-web',
  name: 'Web of life',
  ticket: 'life-web',
  fields: { open: () => import('../../search/field/world/life').then(m => m.lifeFields) },
  verbs: [{
    name: 'life', calculates: true, words: 'web|kinds|numbers|fuels|why|gone [KIND] LAT LON', inputs: 'action first:string second:string third?:string', actions: { web: [2, 2], kinds: [2, 2], numbers: [2, 2], fuels: [2, 2], why: [3, 3], gone: [3, 3] },
    help: 'Who lives at a place on the clock\'s date, who eats whom, how many, what is laid down, why a kind is there, and what follows when it is gone. --kind names the body',
    example: 'life web 10 20', needs: 'a visited star (go star)', options: ['kind'],
    answer: ask => import('./ask').then(m => m.lifeAsked(ask)),
  }],
} satisfies Plug;
