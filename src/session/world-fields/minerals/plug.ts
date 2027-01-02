import type { ToolPlug as Plug } from '../../plug/cards';

export default {
  id: 'minerals',
  name: 'Minerals and elements',
  ticket: 'minerals',
  reads: ['ages', 'crust', 'magnetism', 'climate', 'minerals'],
  gives: {
    minerals: {
      from: ['ages', 'crust', 'magnetism', 'climate'],
      open: async (take, universe) => (await import('./face')).openMinerals(take, universe),
    },
  },
  fields: { open: async () => {
    const { planetMineralFields, groundMineralFields } = await import('./fields');
    const { arableGroundField } = await import('./reserve-tools');
    return [...planetMineralFields, ...groundMineralFields, arableGroundField];
  } },
  world: { when: {}, open: async host => (await import('./view.dev')).mineralsView(host) },
  views: [
    { id: 'iron', label: 'Iron', sentence: 'Show iron mass share and iron-oxide ore belts across a world.', scale: 'Mass share (0 to 1)' },
    { id: 'ores', label: 'Ores', sentence: 'Show dominant ore kind and grade by plate edges, vents and floor age.', scale: 'Ore grade share (0 to 1)' },
    { id: 'rock', label: 'Rock', sentence: 'Show primary rock lithology on the ground.', scale: 'Rock kind' },
  ],
  doctor: (asked, take) => import('./reserve-tools').then(m => m.mineralsDoctor(asked, take)),
  verbs: [{
    name: 'minerals', calculates: true, words: 'LAT LON|map [WHAT]|hill [WHAT]|reserves|resources LAT LON', inputs: 'latitude:number:deg longitude:number:deg', example: 'minerals 10 20 --address 10/273/448/247/0>11/0/0/0/39>A1', options: ['kind', 'grid'],
    flags: {
      address: 'body address for a point reading',
      cell: 'metres',
      depth: 'depth share from 0 to 1',
      dig: 'maximum digging depth in metres',
      grade: 'minimum mineral grade as a mass share from 0 to 1',
    },
    checks: [
      { holds: ({ flags }) => flags.cell === undefined || Number(flags.cell) > 0, say: 'Give --cell as a positive size in metres' },
      { holds: ({ flags }) => flags.depth === undefined || (Number(flags.depth) >= 0 && Number(flags.depth) <= 1), say: 'Give --depth from 0 to 1' },
      { holds: ({ flags }) => flags.grid === undefined || (Number(flags.grid) >= 2 && Number(flags.grid) <= 90), say: 'Give --grid between 2 and 90 latitude bands' },
    ],
    help: 'Read rock, ores and ices. Reserves and resources report shallow minerals in kilograms and farmable area in square metres for a world or a place.',
    answer: ask => import('./ask').then(m => m.mineralsVerb(ask)),
  }],
} satisfies Plug;
