import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'world-events',
  name: 'Happenings',
  ticket: 'happenings',
  reads: ['ages', 'births', 'weather', 'waters', 'crust', 'magnetism', 'minds', 'peoples', 'works', 'life', 'changes', 'happenings'],
  gives: {
    happenings: {
      from: ['ages', 'births', 'weather', 'waters', 'crust', 'magnetism', 'minds', 'peoples', 'works', 'life', 'changes'],
      open: async (take, universe) => (await import('./face')).openHappenings(take, universe),
    },
  },
  changes: {
    prevent: { of: 'body', name: 'Prevented happening', unit: 'id' },
  },
  fields: {
    science: 'physics',
    open: async () => (await import('./inspect/fields')).happeningFields,
  },
  views: [{
    id: 'calendar',
    label: 'Happenings calendar',
    sentence: 'Show active and upcoming happenings at this place and mark active surface events.',
    scale: 'Gold flare/nova, cyan storm/tide, red quake/eruption, white eclipse/fall',
  }],
  world: {
    open: async host => (await import('./inspect/view')).happeningsView(host),
  },
  doctor: ({ address }) => address === null
    ? { of: 'happenings', state: 'late', says: 'No place selected for happenings.', next: 'happenings kinds' }
    : { of: 'happenings', state: 'healthy', says: 'Happenings calendar ready at ' + (address || 'the universe'), next: 'happenings span century' },
  verbs: [{
    order: 37,
    name: 'happenings',
    words: '[now|span|next|last|kinds|why|watch|visit] [hour|day|year|century|seconds|kind]',
    actions: { now: [0, 0], span: [0, 1], next: [0, 1], last: [0, 1], kinds: [0, 0], why: [0, 1], watch: [0, 1], visit: [0, 1] },
    flags: {
      address: 'place address key or universe',
    },
    options: ['here', 'at', 'kind', 'distance', 'lat', 'lon'],
    checks: [
      { holds: ({ flags }) => flags.distance === undefined || Number(flags.distance) > 0, say: 'Give --distance as a positive number of metres.' },
    ],
    help: 'What happens at an address and when: storms, flares, eclipses, tides, quakes, eruptions, falls, novae, supernovae, kilonovae, torn stars, migrations, works, and saved changes. At a place on a world (--lat, --lon): rain, snow and hail, bows and halos, mirage, aurora, snow lying, flood, landslide and fire. Units: seconds, m, m/s, Mw, VEI, J, W, kg.',
    example: 'happenings kinds',
    photographExample: 'happenings next eclipse',
    needs: 'a visited star (go star) or --address',
    answer: async ask => (await import('./inspect/verb')).happeningsVerb(ask),
  }],
} satisfies Plug;
