import type { ToolPlug as Plug } from '../plug/cards';
import type {} from './gives';

export default {
  id: 'map',
  name: 'Map',
  ticket: '202',
  reads: ['map', 'births', 'works', 'journeys', 'web', 'star-tree', 'ground', 'ways'],
  gives: { map: { from: ['births', 'works', 'journeys', 'web', 'star-tree', 'ground', 'ways'], open: async take => (await import('./face')).mapFace(take) } },
  doctor: () => ({ of: 'map view', state: 'late', says: 'The map answers from the web of galaxies to the ground; the page does not draw it yet', next: 'map view web' }),
  verbs: [{
    name: 'map', words: 'view [ADDRESS]|pick ADDRESS X Y|course FROM TO|why ADDRESS MARK', inputs: 'action address? x-or-destination? y?',
    actions: { view: [0, 1], pick: [3, 3], course: [2, 2], why: [2, 2] },
    flags: { width: 'viewport width in pixels', height: 'viewport height in pixels', most: 'mark or course point budget', land: 'flag', push: 'proper acceleration of a long route in m/s²', span: 'metres across the shorter side', zoom: 'magnification of that span', turn: 'degrees about the line of sight', tilt: 'degrees from overhead' },
    help: 'Read the map from the web of galaxies (web) to the ground, mark what is at a pixel, plan a course, or a long route from a spot or to another star, or ask why a mark shows. Nothing moves the visitor',
    example: 'map view 10/273/448/247/0>14/-1/0/0/16403',
    answer: ask => import('./verb').then(({ mapVerb }) => mapVerb(ask)),
  }],
} satisfies Plug;
