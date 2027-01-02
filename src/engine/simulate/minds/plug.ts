import type { Answer } from '../../../universe/address/faces';
import type { Sample } from '../../../search/field';
import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'minds',
  name: 'Animal lives',
  ticket: 'exact-minds',
  reads: ['life', 'ground', 'waters', 'climate', 'happenings', 'minds'],
  gives: { minds: {
    from: ['life', 'ground', 'waters', 'climate', 'happenings'],
    open: (take, universe) => import('./face').then(m => m.openMinds(take, universe)),
  } },
  fields: { async open() {
    const [{ texelM }, { succeeded }, { sayFault }, { animalDensity }] = await Promise.all([
      import('../../../core/math/geometry/cube'), import('../../../core/result'),
      import('../../../session/plug/register'), import('./field'),
    ]);
    return [{
      id: 'ground.animals', name: 'Animal density', unit: 'animals/km²', scale: 'ground', shape: 'ground',
      family: 'generation', science: 'life', range: 'sample', colour: 'powers of ten', finest: 'ground cell',
      cost: 'one dated life census', state: 'used', source: 'Expected count from the local life web', reads: [],
      faces: ['minds'],
      async from(asked, take): Promise<Answer<Sample>> {
        const opened = await animalDensity(asked, take);
        if (!opened.ok) return opened;
        return succeeded<Sample>(({ body, point }) => {
          const world = body();
          if (!world || !point.dir || point.groundLevel === undefined) return 'Choose a ground cell';
          const density = opened.value({ direction: point.dir, cellM: texelM(world.radius, point.groundLevel) });
          return density.ok ? density.value : sayFault(density.error);
        });
      },
    }];
  } },
  doctor: async ({ address, moment }, take) => {
    const [{ mindHealth }, { sayFault }] = await Promise.all([import('./health'), import('../../../session/plug/register')]);
    const health = await mindHealth(address, moment, take);
    return { of: 'minds', state: health.ok ? 'late' : 'fails', says: health.ok ? health.value : sayFault(health.error),
      next: 'minds groups 1 0 0' };
  },
  verbs: [{
    name: 'minds', calculates: true,
    words: 'numbers|census X Y Z CELL_M AREA_M2 [SPECIES]|groups X Y Z|why ADDRESS',
    inputs: 'action x-or-address:string y?:number z?:number cell?:number:m area?:number:m2 species?',
    actions: { numbers: [5, 5], census: [6, 6], groups: [3, 3], why: [1, 1] },
    example: 'minds numbers -0.514496 0.514496 -0.685994 100 1000000 --address 10/35/-9/-16/0>9/0/1/1/69>A1',
    help: 'Read animal numbers, a species census, herds in the census tile at a direction, or the food and group of an addressed animal.',
    flags: { address: 'world address' },
    answer: ask => ask.args[0] === 'groups' || ask.args[0] === 'why'
      ? import('./inventory-verb').then(m => m.readInventory(ask))
      : import('./verb').then(m => m.mindNumbers(ask)),
  }],
} satisfies Plug;
