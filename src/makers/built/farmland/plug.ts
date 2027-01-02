import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'farmland',
  name: 'Farmland',
  ticket: 'farmland',
  onlyWith: 'peoples',
  reads: ['farmland', 'peoples', 'waters', 'ground', 'climate', 'life', 'networks', 'ways'],
  gives: { farmland: {
    from: ['peoples', 'waters', 'climate', 'life'],
    open: take => import('../../../engine/simulate/farmland/face').then(module => module.openFarmland(take)),
  } },
  world: { under: ['systems'], open: host => import('../../../engine/render/farmland/open').then(module => module.openFarmView(host)) },
  views: [{ id: 'fields', label: 'Field boundaries', sentence: 'Show the dated survey of fields and pastures.', flat: true, bare: true }],
  fields: { open: () => import('../../../engine/simulate/farmland/field').then(module => module.farmFields) },
  verbs: [{
    name: 'farmland', calculates: true, words: 'summary|first|fields REGION|crop FIELD|food REGION|access FIELD MOVER|water FIELD|why FIELD|proof REGION',
    inputs: 'action address?:string mover?:string',
    actions: { summary: [0, 0], first: [0, 0], fields: [1, 1], crop: [1, 1], food: [1, 1], access: [2, 2], water: [1, 1], why: [1, 1], proof: [1, 1] },
    help: 'Read the first field or all fields in square metres, crop seasons, food stores in grams, routes and water in litres per second, or compare a region through time.',
    flags: { address: 'world address' }, needs: 'peoples in this universe (open --change peoples=1)', example: 'farmland summary --address 10/35/-9/-16/0>9/0/1/1/69>A1',
    answer: ask => import('../../../engine/simulate/farmland/asked').then(module => module.farmlandAsked(ask)),
  }],
  doctor: (ask, take) => import('../../../engine/simulate/farmland/asked').then(module => module.farmlandDoctor(ask, take)),
} satisfies Plug;
