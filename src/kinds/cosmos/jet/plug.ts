import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'jets',
  name: 'Jets and outflows',
  ticket: '143',
  reads: ['galaxy', 'holes', 'light', 'ages'],
  jobs: async () => [(await import('./outflow/jobs')).flowJobs],
  picture: { host: 'volume', open: async () => (await import('./outflow/part')).outflowHost() },
  world: {
    under: ['galaxies', 'stars'],
    open: async host => (await import('./view')).jetWorld(host),
  },
  views: [{
    id: 'flow',
    label: 'Jets and lobes',
    sentence: 'Trace young-star shocks, relativistic jets, radio lobes, bent tails and nuclear dust rings.',
    flat: true,
  }],
  fields: {
    science: 'physics',
    open: async () => (await import('./field')).jetFields,
  },
  doctor: async (ask, take) => {
    const [{ jetDoctor }, { sayFault }] = await Promise.all([
      import('./inspect'),
      import('../../../session/plug/register'),
    ]);
    return jetDoctor(ask, take, sayFault);
  },
  verbs: [{
    name: 'jets',
    calculates: true,
    words: 'inspect [ADDRESS]|why [ADDRESS]|radio [ADDRESS]|bands [ADDRESS]|history [ADDRESS]|flow',
    inputs: 'action address?',
    actions: { inspect: [0, 1], why: [0, 1], radio: [0, 1], bands: [0, 1], history: [0, 1], flow: [0, 0] },
    flags: {
      band: 'band names separated by commas (visible, near-ir, mid-ir, radio, soft-xray)',
      young: 'early cosmic time in Gyr for history comparison',
      old: 'late cosmic time in Gyr for history comparison',
    },
    checks: [
      {
        holds: ({ flags }) => flags.young === undefined || (Number.isFinite(Number(flags.young)) && Number(flags.young) > 0.2),
        say: 'Give --young as cosmic time in Gyr above 0.2.',
      },
      {
        holds: ({ flags }) => flags.old === undefined || (Number.isFinite(Number(flags.old)) && Number(flags.old) > 0.2),
        say: 'Give --old as cosmic time in Gyr above 0.2.',
      },
    ],
    example: 'jets inspect 10/24/-26/-27/0',
    help: 'Inspect young-star shock jets, galactic-heart jets, bent tails, aged radio lobes and dusty rings with power in W, length in au or kpc, and break frequencies in GHz.',
    answer: async ask => (await import('./inspect')).jetsAsked(ask),
  }],
} satisfies Plug;
