import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'primordial',
  name: 'First light',
  ticket: '145, 137',
  reads: ['light', 'ages', 'galaxy', 'star-tree'] as const,
  picture: {
    host: 'volume' as const,
    open: async (lease, take) => (await import('./picture.gpu')).openPrimordialPicture(lease, take),
  },
  world: {
    under: ['web'] as const,
    // source: web/journey.ts, the clearing fog and first-star regimes begin at redshift 5.
    when: { earlyRedshift: 5, pictureModes: true as const },
    open: async host => (await import('./web/world')).primordialWorld(host),
  },
  fields: {
    science: 'physics' as const,
    open: async () => (await import('./web/fields')).primordialFields,
  },
  jobs: async () => (await import('./jobs')).primordialJobs(),
  views: [
    { id: 'first-light', label: 'First light', sentence: 'Show the wall of first light, dipole, cluster shadows and recombination slab.', flat: true as const },
    { id: 'polarised', label: 'First light polarisation', sentence: 'Show E-mode polarisation patterns across the wall of first light.', flat: true as const },
    { id: 'web-gas', label: 'Cosmic web gas', sentence: 'Show cool filament gas and hot cluster atmospheres in the cosmic web.', flat: true as const },
    { id: 'bubbles', label: 'Clearing bubbles', sentence: 'Show ionised bubbles clearing neutral hydrogen round early galaxies and quasars.', flat: true as const },
    { id: 'early-galaxy', label: 'Early galaxy', sentence: 'Show a seeded high-redshift galaxy from the catalogue in its own or redshifted light.', flat: true as const },
    { id: 'deep-field', label: 'Deep field', sentence: 'Show a deep space telescope exposure of catalogued galaxies along the light cone.', flat: true as const },
    { id: 'dark-ages', label: 'Dark ages', sentence: 'Show neutral hydrogen at 21 cm and the glowing sky before the first stars.', flat: true as const },
  ],
  verbs: [
    {
      name: 'first-light', words: '', example: 'first-light',
      flags: { moment: 'universe clock ticks' } as Readonly<Record<string, string>>,
      help: 'Read when first light left, how far away it is in comoving Mpc, and its temperature at the eye.',
      calculates: true as const,
      answer: async ({ how, moment, flags }) => {
        if (flags.moment !== undefined) {
          const at = (await import('../../../universe/time/clock')).read(flags.moment);
          if (!at.ok) return { ok: false, error: { kind: 'usage', say: at.error.message } };
          moment = at.value;
        }
        return (await import('./verb')).firstLightAsked(moment, how);
      },
    },
    {
      name: 'deep-field', words: '', example: 'deep-field --exposure 600 --slices 2',
      flags: { exposure: 'exposure time in seconds', fov: 'field width in arcseconds', slices: 'number of light-cone slices', 'from-mpc': 'starting comoving distance in Mpc' } as Readonly<Record<string, string>>,
      help: 'Expose a deep field from the seeded galaxy catalogue along the light cone with detector noise and unresolved EBL.',
      calculates: true as const,
      answer: async ask => (await import('./verb')).deepFieldAsked(ask),
    },
    {
      name: 'bubble', words: '[ADDRESS]', example: 'bubble --z 11',
      inputs: 'address?',
      flags: { z: 'redshift', address: 'catalogue galaxy address' } as Readonly<Record<string, string>>,
      help: 'Solve the ionised bubble front cleared round a seeded early galaxy or quasar halo in comoving Mpc.',
      calculates: true as const,
      answer: async ask => (await import('./verb')).bubbleAsked(ask),
    },
    {
      name: 'early-flight', words: '', example: 'early-flight --steps 12',
      flags: { steps: 'number of waypoints from home to first light' } as Readonly<Record<string, string>>,
      help: 'Trace a continuous path from home through the cosmic web, clearing bubbles and dark ages to first light.',
      calculates: true as const,
      answer: async ask => (await import('./verb')).earlyFlightAsked(ask),
    },
  ],
  doctor: async (ask, take) => (await import('./verb')).primordialDoctor(ask, take),
} satisfies Plug;
