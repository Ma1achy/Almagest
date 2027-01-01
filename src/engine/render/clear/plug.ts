import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'clear',
  name: 'Clear light and interfaces',
  ticket: '168',
  reads: ['light', 'waters'],
  world: {
    under: ['ground'],
    open: async host => (await import('./overlay')).openClearOverlay(host),
  },
  fields: {
    open: async () => (await import('./measure')).clearFields,
  },
  views: [
    { id: 'order', label: 'Clear depth order', sentence: 'Inspect depth-ordered clear interfaces and media crossings.', flat: true,
      onBare: { waits: 'the order of clear surfaces along a ray in the clear pass' } },
    { id: 'refraction', label: 'Clear refraction', sentence: 'Inspect Snell deflection angles and critical-angle cones.', flat: true,
      onBare: { waits: 'the bent rays of the clear pass' } },
    { id: 'thickness', label: 'Optical thickness', sentence: 'Show the fraction of red, green and blue light reaching the bed through ice and water.', scale: 'Black 0 to white 1', flat: true },
    { id: 'work', label: 'Clear ray work', sentence: 'Count clear interface crossings and volume steps per tile.', flat: true,
      onBare: { waits: 'the counts of crossings and steps in the clear pass' } },
  ],
  verbs: [{
    name: 'optics',
    calculates: true,
    words: 'why [ADDRESS]|column GROUND_ADDRESS|slab INDEX THICKNESS_M [ANGLE_DEG]|water DEPTH_M [CHLOROPHYLL_MG_M3] [SILT_G_M3]|sheet SUBSTANCE THICKNESS_M|ice THICKNESS_M [ANGLE_DEG]',
    inputs: 'action? first? second? third?',
    example: 'optics slab 1.52 0.004 35',
    options: ['distance'],
    flags: {
      index: 'refractive index (dimensionless)',
      thickness: 'layer thickness in metres',
      angle: 'incidence angle in degrees',
    },
    actions: {
      why: [0, 1],
      column: [1, 1],
      slab: [0, 3],
      water: [0, 3],
      sheet: [0, 2],
      ice: [0, 2],
    },
    help: 'Use column at a ground tile centre to compare surface and bed light. Set the sample width in metres with --distance. Inspect Fresnel reflection, Snell bending, Beer-Lambert thickness tint, water/ice optics and Kubelka-Munk sheet transmission with units.',
    answer: async ask => (await import('./measure')).measureClear(ask),
  }],
  doctor: async (ask, take) => (await import('./measure')).checkClear(ask, take),
} satisfies Plug;
