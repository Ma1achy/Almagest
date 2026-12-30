import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'body-motion',
  name: 'Motion and poses',
  ticket: 'body-motion',
  reads: ['motion', 'bodies', 'minds', 'ground', 'contact', 'planet', 'weather'],
  gives: { motion: {
    from: ['bodies', 'minds', 'ground', 'contact', 'planet', 'weather'],
    open: (take, universe) => import('./face').then(m => m.openMotion(take, universe)),
  } },
  verbs: [{
    name: 'poses', calculates: true, words: 'individual ID|stand SPECIES NUMBER AGE X Y Z CELL_M',
    inputs: 'action id number?:integer age?:number:share x?:number y?:number z?:number cell?:number:m',
    actions: { individual: [1, 1], stand: [7, 7] },
    flags: { address: 'world address' },
    example: 'poses stand life:3611183488:changed:base:earth:fauna:steppe-horse 1 0.55 -0.215997254 -0.140378502 0.96625 1 --address 10/35/-9/-16/0>9/0/1/1/69>A1',
    help: 'Read bones and solid footholds of a posed animal. Stand places a body for inspection at the supplied direction.',
    answer: ({ address, flags, moment, args, take }) => import('./verb').then(m => m.addressedPose({ address: flags.address ?? address ?? '', moment }, args, take)),
  }],
  views: [
    { order: 22, id: 'poses', label: 'Poses and footholds', sentence: 'Draw bones, joints, footholds, targets and paths from the clock.', scale: 'White bones, green planted feet, amber swing, cyan targets, grey path', live: true, flat: true },
  ],
} satisfies Plug;
