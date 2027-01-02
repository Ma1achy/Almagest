import type { RainTable } from '../../../makers/land/weather/sky/rain-share';
import type { Plug } from '../../plug/contract';

export default {
  id: 'weather',
  name: 'Weather',
  ticket: 'weather',
  reads: ['planet', 'crust', 'climate', 'weather', 'ages', 'star-tree'],
  finders: [
    { names: ['clouds', 'world with clouds'], read: async ask => (await import('./find')).findWeather(ask, 'clouds') },
    { names: ['storms', 'storm'], read: async ask => (await import('./find')).findWeather(ask, 'storms') },
    { names: ['world with seas, clouds and storms', 'seas, clouds and storms', 'seas clouds and storms'], read: async ask => (await import('./find')).findWeather(ask, 'wet') },
    { names: ['clouds and storms', 'world with clouds and storms'], read: async ask => (await import('./find')).findWeather(ask, 'both') },
  ],
  jobs: {
    topics: ['rain by latitude'],
    open: async (_group, takeFor) => [(await import('./rain-job')).rainJobs(takeFor!)],
    news: async (_topic, value) => { (await import('../../../makers/land/weather/sky/rain-share')).takeRain(value as RainTable); },
  },
  gives: { weather: { from: ['planet', 'crust', 'climate'], open: async take => (await import('./face')).weatherFrom(take) } },
  fields: { science: 'climate', open: () => import('./fields').then(m => m.weatherFields) },
  verbs: [{
    name: 'weather', calculates: true, words: 'LAT LON', inputs: 'latitude:number:deg longitude:number:deg', example: 'weather 10 20', needs: 'a visited star (go star)', options: ['kind', 'height'],
    help: 'Say the weather at a place now, and why. --height in metres, --kind names the body',
    answer: ask => import('./asked').then(m => m.weatherAsked(ask)),
  }, {
    name: 'storm', calculates: true, words: 'ADDRESS LAT LON [ID]', inputs: 'address:string latitude:number:deg longitude:number:deg id?',
    // source: Hala’s centre at the epoch, seed 1, on UnS 27M W14-6012S-A1-V.
    example: 'storm 10/35/-9/-16/0>9/0/1/1/69>A1 28.80375 -17.13920 low:N:0:1:-1 --at 0', options: ['at', 'height', 'distance'],
    help: 'Read the weather and the track of one storm by world address. Give its ID or read the storm near the requested place.',
    answer: ask => import('./storm-verb').then(m => m.stormAsked(ask)),
  }],
} satisfies Plug;
