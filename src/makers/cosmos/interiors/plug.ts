import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'interiors',
  name: 'Insides and their past',
  ticket: 'one-past',
  reads: ['planet', 'magnetism', 'interior', 'worldPast'],
  gives: {
    worldPast: { from: ['planet', 'magnetism'], open: async take => (await import('./past/face')).worldPastFrom(take) },
  },
  verbs: [{
    name: 'past', calculates: true, words: '[ADDRESS] [GYR]', inputs: 'address? gyr?:number:Gyr', example: 'past 1/0/0/0/0/b -3',
    help: 'Read the dated life of a planet or moon: heat, radius, air, sea and field at a date in billions of years from now, and the events up to it with their causes. Pa, K, m, kg, W/m², mm a year, T.',
    answer: async ask => (await import('./past/verb')).pastAsked(ask),
  }],
  doctor: async ({ address, moment }, take) => {
    if (!take) return undefined;
    const { pastHealth } = await import('./past/health');
    const health = await pastHealth(address, moment, take);
    if (!health.ok) return { of: 'past', state: 'fails', says: 'what' in health.error ? health.error.what : health.error.kind };
    return health.value ? { of: 'past', state: health.value.exact ? 'healthy' : 'fails', says: health.value.says, next: 'past ' + address } : undefined;
  },
} satisfies Plug;
