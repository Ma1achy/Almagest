import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'machines',
  name: 'Machines',
  ticket: 'built-things',
  onlyWith: 'peoples',
  reads: ['machines', 'substances', 'machine-sites', 'networks', 'ground'],
  gives: {
    machines: { from: ['substances', 'machine-sites'], open: (take, universe) => import('./machines').then(module => module.openMachines(take, universe)) },
    'machine-sites': { from: ['networks', 'ground'], open: async take => {
      const [{ openMachineSites }, { localToSphereDir }] = await Promise.all([
        import('./sites'), import('../../../engine/render/settlements/draw'),
      ]);
      return openMachineSites(take, localToSphereDir);
    } },
  },
  world: { under: ['settlements/town', 'settlements/building-detail'], open: host =>
    import('../../../engine/render/settlements/machine').then(module => module.openInstalledMachines(host)) },
  fields: { open: () => import('./machine-field').then(module => module.machineFields) },
  doctor: (ask, take) => import('./commission').then(module => module.machinesDoctor(ask, take)),
  verbs: [{
    name: 'machine', calculates: true, words: '[ADDRESS]', inputs: 'address?:string',
    help: 'Read a machine at the date of the visit. The brief supplies the hand in metres and newtons, the surroundings and power in watts.',
    flags: { brief: 'JSON machine brief, with build date in clock ticks', cell: 'cell size in metres', site: 'flag' },
    needs: 'peoples in this universe (open --change peoples=1)', example: 'machine --brief JSON',
    answer: ask => import('./commission').then(module => module.machineAsked(ask)),
  }, {
    name: 'machine-sites', calculates: true, words: 'X Y Z CELL REACH COUNT',
    inputs: 'x:number y:number z:number cell:number:m reach:number:m count:number',
    help: 'List dated mill and workshop sites near a world direction, with ground height, flow and network power.',
    flags: { address: 'world address' }, needs: 'peoples in this universe (open --change peoples=1)', example: 'machine-sites 0 0 1 1 200 10 --address 10/35/-9/-16/0>9/0/1/1/69>A1',
    answer: ask => import('./commission').then(module => module.machineSitesAsked(ask)),
  }],
} satisfies Plug;
