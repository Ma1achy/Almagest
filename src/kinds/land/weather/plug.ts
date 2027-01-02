import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'cloud-volumes',
  name: 'Clouds and fog',
  ticket: '161',
  causes: {
    chipColumns: { name: 'Lay clouds on the chip', unit: 'on', usual: 0, least: 0, most: 1, step: 1 },
    grow: { name: 'Grow cloud parcels', unit: 'on', usual: 1, least: 0, most: 1, step: 1 },
  },
  reads: ['weather', 'waters', 'crust', 'light', 'clouds', 'particles', 'contact', 'changes', 'ages', 'star-tree'],
  finders: [{ names: ['rainbow cloud', 'nacreous cloud'], read: async ask => (await import('./find')).findRainbowCloud(ask) }],
  jobs: {
    // source: sky/layer.ts, and sky/jobs.ts, which lays every sky in the same hand
    resting: { job: 'sky-layer', estimateMs: 320, sector: 0.99, alone: 'cloud noise' },
    open: async (_group, takeFor) => [(await import('./columns/jobs')).openCloudJobs(takeFor!)],
  },
  fields: { science: 'climate', open: async () => (await import('./fields')).cloudFields },
  doctor: async (ask, take) => (await import('./verb')).checkColumn(ask, take),
  verbs: [{
    name: 'cloud-column', words: 'ADDRESS LAT LON', inputs: 'address:string latitude:number:deg longitude:number:deg',
    help: 'Read cloud depth, transmission, light in nanomaggies and particles. Give cell width with --distance and height above ground with --height in metres.',
    flags: { strike: 'X,Y,Z,DX,DY,DZ,radius,duration in body metres and seconds. Sweep at the requested time.' },
    options: ['distance', 'height', 'at', 'why'], example: 'cloud-column 10/273/448/247/0>11/0/0/0/39>A1 -48.42435 -156.01211 --distance 32 --height 50 --at 43200 --why',
    checks: [{ holds: ({ flags }) => Number(flags.distance) > 0, say: 'Give a positive --distance in metres.' }],
    answer: async ask => (await import('./verb')).columnAsked(ask),
  }, {
    name: 'cloud-view', words: 'ADDRESS LAT LON', inputs: 'address:string latitude:number:deg longitude:number:deg',
    help: 'Fly to a cloud column. Look down from above the cloud or up from within or below it.',
    flags: { aim: 'Bearing clockwise from north and elevation above the horizon in degrees, separated by a comma.' },
    options: ['distance', 'height', 'within'], on: ['soft', 'chip', 'screen'],
    example: 'cloud-view 10/273/448/247/0>11/0/0/0/39>A1 -19.16 -16 --distance 32 --height 5000 --within 120',
    checks: [{ holds: ({ flags }) => Number(flags.distance) > 0 && Number(flags.height) >= 0 && Number(flags.within) > 0,
      say: 'Give --height and --distance in metres and --within in seconds.' }],
    answer: async ask => (await import('./view')).cloudView(ask),
  }] as const,
  world: { under: ['galaxies', 'systems'], open: async host => (await import('./clouds')).cloudWorld(host) },
  views: [{ id: 'light', label: 'Cloud light', sentence: 'Trace the light through cloud, fog and falling rain.', bare: true, flat: true },
    { id: 'cells', label: 'Cloud cells', sentence: 'Outline cells containing cloud or fog and trace falling particles nearby.', flat: true, bare: true }],
  gives: { clouds: { from: ['weather', 'waters', 'crust', 'light'], open: async (take, universe) => (await import('./face')).cloudsFrom(take, universe.seed, universe.how.systems?.['cloud-volumes.grow'] !== 0) } },
} satisfies Plug;
