import type { Plug } from '../../session/plug/contract';

export default {
  id: 'cosmos',
  name: 'Cosmic web and epoch',
  ticket: 'cosmos-plug',
  gives: {
    clock: { open: (_, universe) => import('../../session/web/clock').then(m => m.clockFace(universe)) },
    web: { open: (_, universe) => import('../../session/web/around').then(m => m.webFace(universe)) },
  },
  fields: { open: () => import('../../search/field/space/universe').then(m => m.universeFields) },
  verbs: [
    { order: 3, name: 'time', words: '[set s|step s|date [utc]]', inputs: 'action? value?', help: 'Read or set the clock in seconds or UTC ISO date', example: 'time step 1', options: ['within'],
      answer: ({ page }) => page!('time') },
    { order: 5, name: 'seed', words: '[integer|random]', inputs: 'seed?:integer|random', help: 'Show or set the galaxy seed', example: 'seed',
      answer: ({ page }) => page!('seed') },
    { order: 36, name: 'gen', words: 'things|steps address [n]|again address|part a b|diff seed seed|diff a.json b.json|twice address|why ground [species]', inputs: 'action address|seed?:string|integer otherSeed?:integer',
      actions: { things: [0, 0], steps: [1, 2], again: [1, 1], part: [2, 2], diff: [2, 2], twice: [1, 2], why: [1] },
      help: 'Inspect generation step by step, change and make again, compare seeds or saved builds, or explain ground growth', example: 'gen steps system:42', options: ['out', 'size', 'within', 'change'],
      answer: ({ page }) => page!('gen') },
    { order: 51, name: 'survey', words: 'KIND', inputs: 'kind', help: 'Measure generated systems, worlds or cosmic web tile seams', example: 'survey systems --n 5', photographExample: 'survey worlds --n 500 --fail-if impossible>0', options: ['n', 'seeds', 'fail-if', 'out'],
      answer: ({ page }) => page!('survey') },
  ],
} satisfies Plug;
