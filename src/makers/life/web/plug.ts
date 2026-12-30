import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'life-rounds',
  name: 'Rounds and dealings of life',
  ticket: 'life-changes',
  reads: ['life'],
  verbs: [{
    name: 'rounds', calculates: true, words: 'rounds|dealings|sickness|swings|wandering LAT LON [LAT LON]',
    inputs: 'action first?:string second?:string third?:string', actions: { rounds: [2, 2], dealings: [2, 2], sickness: [2, 2], swings: [2, 2], wandering: [4, 12] },
    help: 'The round of carbon, nitrogen and phosphorus at a place, who carries pollen and seed, partners and parasites, how sickness spreads, swings of hunter and hunted and wanderings by season.',
    example: 'rounds dealings 75.07 -146.98 --address 10/35/-9/-16/0>9/0/1/1/69>A1',
    flags: { address: 'body address', cell: 'footprint in metres', area: 'land that hosts share, m2', traders: 'people travelling through in a year' },
    answer: async ask => (await import('./verb')).roundVerb(ask),
  }],
} satisfies Plug;
