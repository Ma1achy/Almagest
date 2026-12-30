import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'interiors',
  name: 'Insides and their past',
  ticket: 'one-past',
  reads: ['planet', 'magnetism', 'interior', 'worldPast', 'climate'],
  gives: {
    worldPast: { from: ['planet', 'magnetism'], open: async take => (await import('./past/face')).worldPastFrom(take) },
  },
  verbs: [{
    name: 'past', calculates: true, words: '[ADDRESS] [GYR]', inputs: 'address? gyr?:number:Gyr', example: 'past 10/273/448/247/0>11/0/0/0/39>A1 -3',
    help: 'Read the dated life of a planet or moon: heat, radius, air, sea and field at a date in billions of years from now, and the events up to it with their causes. Pa, K, m, kg, W/m², mm a year, T.',
    answer: async ask => (await import('./past/verb')).pastAsked(ask),
  }, {
    name: 'places', calculates: true, words: '[ADDRESS] [PLACE]', inputs: 'address? place?', example: 'places 10/273/448/247/0>11/0/0/0/39>A1 metallic',
    help: 'Read the places inside a world, or one of them by name: depths in m, pressure in Pa, warmth in K, density in kg/m³, flow in m/s, whether it glows and what could hold there.',
    answer: async ask => (await import('./places/verb')).placesAsked(ask),
  }, {
    name: 'locked', calculates: true, words: '[ADDRESS]', inputs: 'address?', example: 'locked 10/273/448/247/0>11/0/0/0/39>A1',
    help: 'Read a tidally locked world whole, in bands of degrees from the point under its star: warmth in K, rain in m a year, wind towards that point in m/s, ice, the lid in m, its tidal shape in m and the living strip.',
    answer: async ask => (await import('./locked/verb')).lockedAsked(ask),
  }],
  doctor: async ({ address, moment }, take) => {
    if (!take) return undefined;
    const { pastHealth } = await import('./past/health');
    const health = await pastHealth(address, moment, take);
    if (!health.ok) return { of: 'past', state: 'fails', says: 'what' in health.error ? health.error.what : health.error.kind };
    return health.value ? { of: 'past', state: health.value.exact ? 'healthy' : 'fails', says: health.value.says, next: 'past ' + address } : undefined;
  },
} satisfies Plug;
