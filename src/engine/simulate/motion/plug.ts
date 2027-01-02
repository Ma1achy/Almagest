import type { Answer } from '../../../universe/address/faces';
import type { Sample } from '../../../search/field';
import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'body-motion',
  name: 'Motion and poses',
  ticket: 'body-motion',
  world: { under: ['ground'], open: host => import('../../../session/things/animals/world').then(m => m.animalWorld(host)) },
  jobs: async takeFor => (await import('./herd/jobs')).herdJobs(takeFor),
  reads: ['motion', 'bodies', 'minds', 'ground', 'contact', 'planet', 'weather', 'changes'],
  gives: { motion: {
    from: ['bodies', 'minds', 'ground', 'contact', 'planet', 'weather'],
    open: (take, universe) => import('./face').then(m => m.openMotion(take, universe)),
  } },
  fields: { async open() {
    const [{ texelM }, { succeeded }, { sayFault }, { motionSwaySpeed }] = await Promise.all([
      import('../../../core/math/geometry/cube'), import('../../../core/result'),
      import('../../../session/plug/register'), import('./field'),
    ]);
    return [{
      id: 'ground.motion', name: 'Surface motion speed', unit: 'm/s', scale: 'ground', shape: 'ground',
      family: 'physics', science: 'physics', range: 'sample', colour: 'linear', finest: 'ground cell',
      cost: 'one weather sample', state: 'used', source: 'Aerodynamic sway speed from local wind and ground',
      reads: [], faces: ['ground', 'weather', 'planet'],
      async from(asked, take): Promise<Answer<Sample>> {
        const opened = await motionSwaySpeed(asked, take);
        if (!opened.ok) return opened;
        return succeeded<Sample>(({ body, point }) => {
          const world = body();
          if (!world || !point.dir || point.groundLevel === undefined) return 'Choose a ground cell';
          const reading = opened.value({ direction: point.dir, cellM: texelM(world.radius, point.groundLevel) });
          return reading.ok ? reading.value : sayFault(reading.error);
        });
      },
    }];
  } },
  verbs: [{
    name: 'poses', calculates: true, words: 'individual ID|stand SPECIES NUMBER AGE X Y Z CELL_M',
    inputs: 'action id number?:integer age?:number:share x?:number y?:number z?:number cell?:number:m',
    actions: { individual: [1, 1], stand: [7, 7] },
    flags: { address: 'world address' },
    example: 'poses stand life:3611183488:land:32:5704:mixed-third 1 0.55 -0.514496 0.514496 -0.685994 1 --address 10/35/-9/-16/0>9/0/1/1/69>A1',
    help: 'Read bones and solid footholds of a posed animal. Stand places a body for inspection at the supplied direction.',
    answer: ({ address, flags, moment, args, take }) => import('./verb').then(m => m.addressedPose({ address: flags.address ?? address ?? '', moment }, args, take)),
  }],
  views: [
    { order: 22, id: 'poses', label: 'Poses and footholds', sentence: 'Draw bones, joints, footholds, targets and paths from the clock.', scale: 'White bones, green planted feet, amber swing, cyan targets, grey path', live: true, flat: true },
  ],
} satisfies Plug;
