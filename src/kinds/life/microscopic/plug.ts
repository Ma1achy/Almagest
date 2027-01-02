import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'inward',
  name: 'Inward: cells, atoms and nuclei',
  ticket: '70',
  reads: ['inward', 'substances', 'bodies', 'minerals', 'life', 'waters'],
  gives: {
    inward: {
      from: ['substances', 'bodies', 'minerals', 'life', 'waters'],
      open: async (take, universe) => (await import('./inward/face')).openInward(take, universe),
    },
  },
  world: {
    under: ['ground', { level: 'things' }, { level: 'waters' }],
    open: async host => (await import('./inward/world')).inwardWorld(host),
  },
  fields: {
    science: 'physics',
    open: async () => (await import('./inward/fields')).inwardFields,
  },
  views: [{
    id: 'ladder',
    label: 'Inward ladder',
    sentence: 'Show the inward step, scale, instrument eye and thermal motion from metres to nuclei.',
    scale: 'Metres (powers of ten)',
    flat: true,
  }],
  doctor: ask => import('./inward/verb').then(m => m.inwardDoctor(ask)),
  verbs: [{
    name: 'inward',
    calculates: true,
    words: 'step [SIZE_M]|walk [FROM_M] [TO_M]|children [ADDRESS]|why [SIZE_M]|proof',
    inputs: 'action first? second?',
    actions: { step: [0, 1], walk: [0, 2], children: [0, 1], why: [0, 1], proof: [0, 0] },
    example: 'inward proof',
    flags: {
      scale: 'scale size in metres',
      warmth: 'temperature in kelvin',
      subject: 'subject kind (rock, soil, water, leaf, wood, skin, shell, metal, ice, air, alien)',
      material: 'substance id from substances table',
      address: 'place or inward address',
      lat: 'latitude in degrees',
      lon: 'longitude in degrees',
    },
    checks: [
      { holds: ({ flags }) => flags.scale === undefined || Number(flags.scale) > 0, say: 'Give --scale as a positive size in metres' },
      { holds: ({ flags }) => flags.warmth === undefined || Number(flags.warmth) > 0, say: 'Give --warmth as a positive temperature in kelvin' },
      { holds: ({ flags }) => flags.lat === undefined || (Number(flags.lat) >= -90 && Number(flags.lat) <= 90), say: 'Give --lat between -90 and 90 degrees' },
      { holds: ({ flags }) => flags.lon === undefined || (Number(flags.lon) >= -180 && Number(flags.lon) <= 180), say: 'Give --lon between -180 and 180 degrees' },
    ],
    help: 'Inspect any pebble, leaf, water drop or creature from metres down to cells, molecules, atoms and nuclei, with instrument eye, conserved shares and thermal motion.',
    answer: ask => import('./inward/verb').then(m => m.inwardVerb(ask)),
  }],
} satisfies Plug;
