import type { ToolPlug as Plug } from '../../../session/plug/cards';
import type { UniverseAsked } from '../../../universe/address/faces';

export default {
  id: 'enclosures',
  name: 'Enclosures',
  ticket: '269',
  onlyWith: 'peoples',
  reads: ['works', 'changes', 'climate', 'weather', 'waters', 'contact', 'crust', 'small-bodies', 'enclosures'],
  gives: {
    enclosures: {
      from: ['works', 'changes', 'climate', 'weather', 'waters', 'contact', 'crust', 'small-bodies'],
      open: (take, universe?: UniverseAsked) => import('./face').then(module => module.openEnclosures(take, universe)),
    },
  },
  changes: {
    seal: { of: 'thing', name: 'Breach enclosure shell', unit: 'share', range: [0, 0] },
    power: { of: 'thing', name: 'Cut enclosure power', unit: 'W', range: [0, 0] } },
  fields: { open: () => import('./field').then(module => module.enclosureFields) },
  doctor: (ask, take) => import('./inspect').then(module => module.enclosureDoctor(ask, take)),
  verbs: [{
    name: 'enclosures', calculates: true, words: 'bases|sheet|summary|sample|weather|down|walk|proof|overlay|why|breach|cut',
    inputs: 'action?:string', actions: {
      bases: [0, 0], sheet: [0, 0], down: [0, 0], walk: [0, 0], proof: [0, 0], overlay: [0, 0],
      summary: [0, 0], sample: [0, 0], weather: [0, 0], why: [0, 0], breach: [0, 0], cut: [0, 0] },
    flags: { address: 'body for sheet or enclosure address', copy: 'deck index from zero', point: 'deck position X,Y,Z in metres', toward: 'unit direction X,Y,Z in the enclosure frame', cell: 'sample width in metres' },
    checks: [{
      holds: ({ args, flags }) => args[0] !== 'down' || !!flags.point,
      say: 'Give --point X,Y,Z in metres to measure down in m/s².',
    }, {
      holds: ({ args, flags }) => !['sample', 'weather', 'walk', 'proof', 'overlay'].includes(args[0] ?? '') || !!(flags.toward && flags.cell),
      say: 'Give both --toward and --cell for an enclosure sample.',
    }],
    help: 'Survey a body or walk from shell to street. Proof repeats the walk 500 years after departure. Power is in watts and distances in metres.',
    needs: 'peoples in this universe (open --change peoples=1)', example: 'enclosures summary',
    answer: ask => import('./inspect').then(module => module.enclosureVerb(ask)),
  }],
} satisfies Plug;
