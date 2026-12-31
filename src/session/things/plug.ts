import type { Plug } from '../plug/contract';

export default {
  id: 'things',
  name: 'Plants and stones',
  ticket: 'thing-levels',
  reads: ['things', 'ground', 'changes', 'minds', 'light', 'works'],
  gives: { things: { from: ['ground', 'changes'], open: async take => {
    const [{ openThings }, { WORLD_KINDS }] = await Promise.all([import('./face'), import('../../kinds/shared/registry/world')]);
    return openThings(take, WORLD_KINDS);
  } } },
  picture: { host: 'solid', open: async (lease, take) => {
    const [{ openThings }, { drawnCode }, { lightHere }] = await Promise.all([import('../../engine/render/things/host.gpu'), import('../../kinds/shared/registry/drawn'), import('../surface/sphere')]);
    return openThings(lease, asked => lightHere(take, asked), drawnCode);
  } },
  world: { under: ['stars', 'ground'], open: host => import('./crew').then(m => m.pageThings(host)) },
  levelViews: () => import('../../kinds/shared/registry/world').then(m => m.WORLD_KINDS.map(kind => kind.id)),
  views: [{
    order: 7.6, id: 'thing-marks', label: 'Thing marks', sentence: 'Show the pins, outlines and labels for things on the ground.',
    bare: true, marks: { levels: ['things'], layers: ['marks', 'lines', 'letters'] },
  }, {
    id: 'things/census', label: 'Animal census', sentence: 'Mark animal census tiles on the measured ground.',
    scale: 'Each label gives the number of animals represented by its tile.', flat: true,
  }],
  verbs: [{
    order: 41, name: 'things', words: 'ADDRESS X Y Z RADIUS_M METRES_PER_PIXEL COUNT',
    inputs: 'address:string x:number y:number z:number radius:number:m size:number:m-per-px count:number',
    help: 'Read placed things at a direction and picture scale',
    example: 'things 10/35/-9/-16/0>9/0/1/1/69>A1 -0.215997254 -0.140378502 0.96625 10 0.1 8',
    answer: ask => import('./nearby-verb').then(m => m.nearbyVerb(ask)),
  }],
  fields: { open: () => import('../../search/field/world/things').then(m => m.thingFields) },
  jobs: {
    fallback: true,
    open: async () => {
      const [{ WORLD_KINDS }, { thingJobs }] = await Promise.all([import('../../kinds/shared/registry/world'), import('../../kinds/shared/registry/thing-jobs')]);
      return thingJobs(WORLD_KINDS);
    },
  },
} satisfies Plug;
