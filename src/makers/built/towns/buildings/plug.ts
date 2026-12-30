import type { ToolPlug as Plug } from '../../../../session/plug/cards';

export default {
  id: 'buildings',
  name: 'Buildings',
  ticket: 'built-things',
  onlyWith: 'peoples',
  reads: ['town-works', 'buildings', 'building-contact', 'peoples', 'networks', 'life', 'climate', 'substances', 'waters', 'ground', 'changes'],
  changes: {
    started: { of: 'thing', name: 'Start building', unit: 'true' },
    opened: { of: 'thing', name: 'Open building', unit: 'true' },
    repaired: { of: 'thing', name: 'Repair building', unit: 'true' },
    ruined: { of: 'thing', name: 'Leave building to decay', unit: 'true' },
    rebuilt: { of: 'thing', name: 'Start rebuilding', unit: 'true' },
    reopened: { of: 'thing', name: 'Reopen building', unit: 'true' },
  },
  gives: { buildings: {
    from: ['peoples', 'life', 'climate', 'substances', 'ground', 'changes'],
    open: (take, universe) => import('./face').then(module => module.openBuildings(take, universe)),
  }, 'town-works': {
    from: ['peoples', 'waters', 'climate', 'ground'],
    open: (take, universe) => import('./works').then(module => module.openWorks(take, universe)),
  }, 'building-contact': {
    from: ['buildings'],
    open: take => import('../../../../engine/render/settlements/contact').then(module => module.openBuildingContact(take)),
  } },
  world: { under: ['settlements/building'], open: host => import('../../../../kinds/built/towns/passages').then(module => module.openPassages(host)) },
  views: [{ id: 'passages', label: 'Building passages', sentence: 'Show passages between rooms and floors.', flat: true, bare: true }],
  fields: { open: () => import('./field').then(module => module.buildingFields) },
  verbs: [{
    name: 'building', calculates: true, words: '[ADDRESS]', inputs: 'address?:string',
    help: 'Read a building or town work, including its rooms or berths and its mesh at the requested scale.',
    flags: { cell: 'cell size in metres', passages: 'flag', contact: 'flag' },
    needs: 'peoples in this universe (open --change peoples=1)', example: 'building "10/273/448/247/0>11/0/0/0/39>A1>thing region/2/settlement/7/bldg/p0-0"',
    answer: ask => import('./inspect').then(module => module.buildingAsked(ask)),
  }, {
    name: 'building-plots', calculates: true, words: '[SITE]', inputs: 'site?:string',
    help: 'List building addresses on occupied plots at this date.',
    flags: { address: 'world address' }, needs: 'peoples in this universe (open --change peoples=1)', example: 'building-plots --address 10/35/-9/-16/0>9/0/1/1/69>A1',
    answer: ask => import('./inspect').then(module => module.buildingPlotsAsked(ask)),
  }, {
    name: 'boat-berth', calculates: true, words: 'DESIGN X Y Z CELL CARGO',
    inputs: 'design:string x:number y:number z:number cell:number:m cargo:number:kg',
    help: 'Test a boat in the liquid at this date. Give a body direction, cell size in metres and cargo in kilograms.',
    flags: { address: 'world address', centre: 'cargo centre along, across and above the hull in metres' },
    needs: 'peoples in this universe (open --change peoples=1)', example: 'boat-berth rowing 1 0 0 2 75 --centre 0,0,0.3 --address 10/273/448/247/0>11/0/0/0/39>A1',
    answer: ask => import('./boat/inspect').then(module => module.boatAsked(ask)),
  }],
  doctor: (ask, take) => import('./inspect').then(module => module.buildingsDoctor(ask, take)),
} satisfies Plug;
