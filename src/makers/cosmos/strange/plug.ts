import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'strange-worlds',
  name: 'Strange worlds and non-spherical faces',
  ticket: 'strange-worlds',
  reads: ['interior', 'climate', 'crust', 'waters', 'weather', 'ages', 'light', 'star-tree'],
  finders: [
    { names: ['strange world', 'strange'], byTrait: true, read: async ask => (await import('./find')).findStrange(ask) },
  ],
  fields: {
    science: 'geology',
    open: async () => (await import('./fields')).strangeFields,
  },
  views: [
    {
      order: 64,
      id: 'strange-shape',
      label: 'Figure departure',
      sentence: 'Show height departure from a sphere in metres on stretched, flattened or touching worlds.',
      scale: 'Metres from mean radius',
    },
    {
      order: 65,
      id: 'strange-gravity',
      label: 'Effective gravity',
      sentence: 'Show local effective gravity in m/s² and plumb tilt from spin and companion tides.',
      scale: 'm/s² and degrees of plumb tilt',
    },
    {
      order: 66,
      id: 'strange-chemistry',
      label: 'Surface chemistry',
      sentence: 'Show strange surface composition, melt basins and metal-frost condensation zones.',
      scale: 'One hue per surface chemistry',
    },
  ],
  doctor: async (ask, take) => (await import('./doctor')).strangeDoctor(ask, take),
  verbs: [{
    name: 'strange',
    calculates: true,
    words: 'list|world|walk|why|check [TARGET] [LAT0] [LON0] [LAT1] [LON1]',
    inputs: 'action? target? lat0?:number:deg lon0?:number:deg lat1?:number:deg lon1?:number:deg',
    actions: {
      list: [0, 0],
      world: [0, 1],
      walk: [0, 5],
      why: [0, 1],
      check: [0, 0],
    },
    flags: {
      walksteps: 'whole number of steps along a surface walk (2 to 256)',
      allowimagined: 'flag',
    },
    help: 'Inspect all 30 strange world kinds or a visited planet address: surface chemistry, non-spherical shape, effective gravity, plumb tilt, weather, three causal why sentences, and a walk on non-spherical terrain. Units: m, kg, Pa, K, m/s, m/s2, deg, kg/s.',
    example: 'strange list',
    answer: async ask => (await import('./verb')).strangeVerb(ask),
  }],
} satisfies Plug;
