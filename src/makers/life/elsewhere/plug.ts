import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'life-elsewhere',
  name: 'Life elsewhere',
  ticket: 'life-changes',
  verbs: [{
    name: 'elsewhere', calculates: true, words: 'kinds|places [N]|at KIND|system', inputs: 'action first?:string second?:string',
    actions: { kinds: [0, 0], places: [0, 1], at: [1, 1], system: [0, 0] },
    help: 'Ask places for solvent, energy, stuff and time and read which life could begin, or why none: seas under ice, deep rock, cloud decks, methane lakes, high pressure ice, sunless worlds, kneaded moons, comets and written places. --imagined tries other chemistries.',
    example: 'elsewhere places 20',
    flags: { place: 'seed of the place for elsewhere at', imagined: 'try chemistries other than water and carbon' },
    answer: async ask => (await import('./verb')).elsewhereVerb(ask),
  }],
} satisfies Plug;
