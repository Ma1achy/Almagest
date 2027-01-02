import type { ToolPlug as Plug } from '../../session/plug/cards';

export default {
  id: 'route',
  name: 'Routes',
  ticket: '71, 209',
  reads: ['births', 'star-around', 'ground', 'ways'],
  doctor: () => ({ of: 'routes', state: 'late', says: 'Routes are planned and sampled at any date; the page does not yet fly them', next: 'route plan FROM TO' }),
  verbs: [{
    name: 'route', words: 'plan|at|arc|save|why|ride FROM TO', inputs: 'action from-or-saved to?', calculates: true,
    actions: { plan: [1, 2], at: [1, 2], arc: [1, 2], save: [1, 2], why: [1, 2], ride: [1, 2] },
    flags: { via: 'place keys to go round on the way, with ; between them', pad: 'latitude,longitude of the ship in degrees, walked to from the departure spot', push: 'proper acceleration in m/s²', depart: 'departure clock steps', at: 'clock steps of any date of the journey', most: 'arc point budget', watch: 'seconds of watching the flight, below zero on the way to its start' },
    help: 'Plan a route on true orbits from a spot, orbit or star to another: what to burn, when, how long, what one passes. A stop is a place key, with @latitude,longitude for a spot on the ground; the name of a kept flight, as earth-moon-mars, stands for the whole order',
    example: 'route plan 10/273/448/247/0>0/1/0/0/8785>Earth 10/273/448/247/0>0/1/0/0/8785>Mars',
    answer: ask => import('./verb').then(({ routeVerb }) => routeVerb(ask)),
  }],
} satisfies Plug;
