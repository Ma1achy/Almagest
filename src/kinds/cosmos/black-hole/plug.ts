import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'black-holes',
  name: 'Black holes',
  ticket: 'black-holes',
  causes: {
    primordialShare: { name: 'Hypothetical primordial holes', unit: 'share of dark matter', usual: 0, least: 0, most: 1, step: .01 },
    // source: compact/sheets.py primordial, visible peak at 10^22 g through the upper end of the study at 10^24 g.
    primordialMass: { name: 'Mass of each primordial hole', unit: 'log₁₀ kg', usual: 19, least: 19, most: 21, step: 1 },
  },
  reads: ['hole-records', 'ages', 'galaxy', 'gas-levels', 'star-tree'],
  finders: [
    { names: ['black hole', 'black holes'], read: async ask => (await import('./find')).findHoles(ask) },
  ],
  gives: {
    'hole-records': { from: ['ages', 'galaxy', 'gas-levels'], open: async (take, universe) => (await import('./face')).holeRecordsFace(take, universe) },
    holes: { from: ['hole-records'], open: async take => (await import('./face')).holesFace(take) },
    'disc-profile': { from: ['hole-records'], open: async take => (await import('./disc/face')).discProfile(take) },
  },
  world: { under: ['galaxies'], open: async host => (await import('./disc/view')).heartView(host) },
  views: [{ id: 'structure', label: 'Black hole structure', sentence: 'Trace both jets and the disc temperature before light bends.', flat: true }],
  fields: { open: async () => [(await import('./field')).nuclearFlux] },
  doctor: (ask, take) => import('./inspect').then(module => module.holeDoctor(ask, take)),
  verbs: [{
    name: 'holes', inputs: 'address?', words: '[ADDRESS]', example: 'holes 9/-7/7/-12/1',
    flags: { block: 'level,x,y,z to find stellar holes', primordial: 'x,y,z for a star lattice cell', radio: 'yes for lobe breaks in GHz', structure: 'yes for disc temperatures and jet lengths', go: 'yes to fly there', why: 'yes to explain the feeding' },
    help: 'Read mass in kg, radii in m, feeding in kg/s, power in W and galaxy history in billions of years.',
    calculates: true,
    answer: async ask => (await import('./inspect')).holesAsked(ask),
  }],
} satisfies Plug;
