import type { ToolPlug as Plug } from '../plug/cards';

export default {
  id: 'good-views',
  name: 'Good views',
  ticket: 'good-views',
  reads: ['light', 'weather', 'ground', 'waters', 'things', 'ages', 'good-views'],
  gives: {
    'good-views': {
      from: ['light', 'weather', 'ground', 'waters', 'things', 'ages'],
      open: async (take, universe) => (await import('./face')).goodViewsFace(take, universe),
    },
  },
  world: { open: async host => (await import('./world')).goodViewsWorld(host) },
  views: [{
    id: 'marks',
    label: 'Good view marks',
    sentence: 'Mark high-scoring places, stands, lenses, and hours without moving the eye or changing the light.',
    flat: true, marks: { fromWorld: true },
  }],
  fields: { open: async () => (await import('./field')).goodViewFields },
  doctor: async (ask, take) => (await import('./doctor')).goodViewsDoctor(ask, take),
  verbs: [{
    name: 'good-views',
    calculates: true,
    words: 'offers [ADDRESS]|score [ADDRESS] [LAT LON]|why [ADDRESS] [LAT LON]|hours [ADDRESS] [LAT LON]|check [ADDRESS]',
    inputs: 'action? address? lat?:number:deg lon?:number:deg',
    example: 'good-views offers 10/273/448/247/0>11/0/0/0/39>A1',
    needs: 'a world place key or a visited world',
    options: ['at', 'height', 'distance'],
    flags: {
      address: 'world address',
      cell: 'cell size in metres',
      most: 'maximum view marks to offer',
      bearing: 'azimuth clockwise from north in degrees',
      fov: 'vertical field of view in degrees',
      span: 'search window in hours',
      direction: 'unit surface vector X,Y,Z',
    },
    actions: {
      offers: [0, 3],
      score: [0, 3],
      why: [0, 3],
      hours: [0, 3],
      check: [0, 3],
    },
    help: 'Score places, hours, stands, lenses and rare events on any seeded world and offer them as marks without moving the visitor or changing the light. --at is in seconds, --cell and --distance in metres, --height in metres above ground, --bearing and --fov in degrees, and --span in hours.',
    answer: ask => import('./verb').then(m => m.goodViewsVerb(ask)),
  }],
} satisfies Plug;
