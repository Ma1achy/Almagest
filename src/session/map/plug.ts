import type { ToolPlug as Plug } from '../plug/cards';
import type {} from './gives';

export default {
  id: 'map',
  name: 'Map',
  ticket: '202',
  reads: ['map', 'births', 'works', 'journeys', 'web', 'star-tree', 'star-around', 'ground', 'ways'],
  gives: { map: { from: ['births', 'works', 'journeys', 'web', 'star-tree', 'star-around', 'ground', 'ways'], open: async take => (await import('./face')).mapFace(take) } },
  doctor: () => ({ of: 'map view', state: 'late', says: 'The map answers from the web of galaxies to the ground; the page does not draw it yet', next: 'map view web' }),
  verbs: [{
    name: 'map', words: 'NAME [ADDRESS]|view [ADDRESS]|pick ADDRESS X Y|course FROM TO|why ADDRESS MARK', inputs: 'name-or-action address? x-or-destination? y?', readsAll: true,
    actions: { view: [0, 1], pick: [3, 3], course: [2, 2], why: [2, 2], '*': [0, 1] },
    options: ['out', 'spot'],
    flags: { width: 'viewport width in pixels', height: 'viewport height in pixels', most: 'mark or course point budget', land: 'flag', push: 'proper acceleration of a long route in m/s²', span: 'metres across the shorter side', zoom: 'magnification of that span', turn: 'degrees about the line of sight', tilt: 'degrees from overhead', ago: 'billions of years ago', over: 'overlay name', 'depth-bar': 'pressure in bar' },
    help: 'Save a body field map, or read and navigate the map from the web of galaxies to the ground. Use maps to see fields at a body.',
    example: 'map view 10/297/449/222/0>14/11264/0/0/1',
    answer: ask => import('./verb').then(({ mapVerb }) => mapVerb(ask)),
  }, {
    name: 'maps', words: '[ADDRESS]', inputs: 'address?', readsAll: true,
    help: 'List the maps and fields for a body. Name a map with map NAME [ADDRESS].',
    example: 'maps 10/35/-9/-16/0>9/0/1/1/69>A1',
    answer: ask => import('./body-verb').then(({ bodyMapVerb }) => bodyMapVerb(ask, true)),
  }],
} satisfies Plug;
