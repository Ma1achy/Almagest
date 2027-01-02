import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'rock-wall',
  name: 'Rock faces and cliffs',
  ticket: '152',
  reads: ['ground', 'crust', 'substances', 'climate', 'weather'],
  views: [{
    id: 'rock-faces',
    label: 'Rock faces',
    sentence: 'Show vertical cliff sheets, overhangs, joints, columns, fault scarps and scree.',
    scale: 'Warm for overhangs and fresh scars, cool for water streaks and lichen',
    flat: true,
  }],
  fields: {
    science: 'geology',
    open: async () => [(await import('./field')).rockWallCliffField],
  },
  doctor: async (ask, take) => (await import('./doctor')).rockWallDoctor(ask, take),
  verbs: [{
    name: 'rock-wall',
    words: 'ACTION [ADDRESS X Y Z CELL_M]',
    inputs: 'action:string address?:string x?:number y?:number z?:number cell?:number:m',
    actions: { at: [5, 5], why: [5, 5], scree: [5, 5], proof: [0, 2] },
    flags: { why: 'yes to include the full geological cause chain' },
    help: 'Inspect vertical cliff sheets, overhangs, columns, folds, fault scarps, water streaks, lichen and banked scree in metres.',
    example: 'rock-wall proof 42 0.1',
    calculates: true,
    answer: async ask => (await import('./verb')).rockWallVerb(ask),
  }],
} satisfies Plug;
