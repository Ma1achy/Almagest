import type { ToolPlug as Plug } from '../../../../../session/plug/cards';

export default {
  id: 'planet-air',
  name: 'Air and sky',
  ticket: '159',
  reads: ['planet', 'weather', 'clouds', 'ground', 'waters', 'light', 'air', 'mean-air', 'world-land', 'changes'],
  jobs: {
    later: 'first',
    open: async (_group, takeFor) => [(await import('./jobs')).openAirJobs(takeFor!)],
    reads: () => import('./face'),
  },
  picture: { host: 'volume', open: async () => (await import('../../../../../engine/render/volume/air/part')).airHost() },
  world: { under: ['galaxies', 'systems'], open: async host => (await import('./world')).airWorld(host) },
  views: [{ id: 'column', label: 'Air column', sentence: 'Read air at zero latitude and longitude on this world.', bare: true, flat: true }],
  fields: { science: 'climate', open: async () => (await import('./fields')).airFields },
  doctor: async (ask, take) => (await import('./verb')).checkAir(ask, take),
  verbs: [{
    name: 'air-ray', words: 'ADDRESS LAT LON', inputs: 'address:string latitude:number:deg longitude:number:deg',
    help: 'Read sky radiance per micrometre and transmission. Give cell width with --distance and height above the surface with --height in metres.',
    flags: { frame: 'Return a linear RGB picture in cd/m2. Give width,height,focalLength in pixels.',
      ray: 'Direction east,north,up. Defaults to the zenith.', paths: 'Compare with this many traced paths, excluding direct discs.' },
    options: ['distance', 'height', 'at', 'why'],
    example: 'air-ray 10/273/448/247/0>11/0/0/0/39>A1 -48.42435 -156.01211 --height 50 --distance 500 --at 43200 --why',
    checks: [{ holds: ({ flags }) => Number(flags.distance) > 0, say: 'Give a positive --distance in metres.' }],
    answer: async ask => (await import('./verb')).airAsked(ask),
  }],
  gives: {
    air: { from: ['planet', 'weather', 'clouds', 'ground', 'waters', 'light'], open: async (take, universe) => (await import('./face')).airFrom(take, universe.seed) },
    'mean-air': { from: ['planet', 'world-land', 'light'], open: async (take, universe) => (await import('./face')).meanAirFrom(take, universe.seed) },
  },
} satisfies Plug;
