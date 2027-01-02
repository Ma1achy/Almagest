import type { Field } from '../../search/field';
import type { ToolPlug as Plug } from '../../session/plug/cards';

export default {
  id: 'sight',
  name: 'Ways of seeing time',
  ticket: 'one-cosmos-in-time',
  async doctor({ moment, how }) {
    const [{ wallOf }, { timeLimitWords }] = await Promise.all([import('./wall'), import('./limit-words')]);
    const wall = wallOf({ mode: 'light-running' }, moment, { cell: [0, 0, 0], offset: [0, 0, 0] }, how);
    if (!wall.ok) return { of: 'first light', state: 'late', says: timeLimitWords(wall.error), next: 'sight' };
    return wall.value
      ? { of: 'first light', state: 'healthy', says: `the wall is ${wall.value.radiusMpc.toFixed(0)} Mpc out at ${wall.value.observedTemperatureK.toFixed(3)} K` }
      : { of: 'first light', state: 'late', says: 'no light has left the gas yet', next: 'sight' };
  },
  fields: {
    open: async (): Promise<readonly Field[]> => [{
      id: 'universe.lightAgo', name: 'Light left this long ago, seen from home', unit: 'Gyr', scale: 'universe', family: 'physics', shape: 'web',
      finest: 'one place', cost: 'two reads of the distance table', source: 'cosmology of the recipe → light time', state: 'used', reads: [], range: 'sample', colour: 'linear',
      sample: s => {
        const law = s.source.cosmos, away = s.point.webMpc!, eta = s.source.etaMpc - Math.sqrt(away[0] * away[0] + away[1] * away[1] + away[2] * away[2]);
        return eta > 0 ? law.ageGyr(law.redshiftAtEtaMpc(s.source.etaMpc)) - law.ageGyr(law.redshiftAtEtaMpc(eta)) : null;
      },
    }],
  },
  verbs: [{
    name: 'sight', words: '[everywhere|light-running|light-stopped]', inputs: 'sight?', example: 'sight light-running',
    flags: { moment: 'universe clock ticks', place: 'x,y,z in Mpc from home' },
    help: 'Read a way of seeing time as it is saved, and the wall of first light it shows: centre and radius in comoving Mpc, temperature in K, age in Gyr.',
    calculates: true,
    answer: async ({ args, flags, moment, how }) => (await import('./verb')).sightAsked(args[0], flags, moment, how),
  }],
} satisfies Plug;
