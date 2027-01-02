import type { Job } from '../../../engine/run/jobs/queue';
import type { UniverseAsked } from '../../../universe/address/faces';
import type { MapNote } from '../../../makers/land/planet-sites/living/ground/relief';
import type { SolvedPlace } from './requests';
import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'planet',
  name: 'Planets and ground',
  ticket: 'planet-levels',
  causes: {
    // source: cloud/alien-lands acf744467, Holm field and lift threshold
    imaginedLand: { name: 'Floating land', unit: 'field strength', usual: 0, least: 0, most: 9, step: 0.05 },
  },
  reads: ['picture', 'substances', 'light', 'ground', 'landforms', 'crust', 'world-land', 'changes', 'minerals', 'climate', 'waters', 'ages', 'star-tree'],
  finders: [
    { names: ['ringed world', 'ringed planet', 'ringed', 'rings'], read: async ask => (await import('./find')).findRinged(ask) },
    { names: ['giant', 'giant planet', 'giant world'], read: async ask => (await import('./find')).findGiants(ask) },
  ],
  doctor: async (ask, take) => (await import('./land/doctor')).groundDoctor(ask, take),
  verbs: [{
    flags: { relief: 'flag' },
    name: 'landforms', words: 'ADDRESS X Y Z CELL_M', inputs: 'address:string x:number y:number z:number cell:number:m',
    help: 'Read landforms, their shares and causes at a direction and cell size in metres. Use --relief for the sum of signed height changes.',
    example: 'landforms 10/273/448/247/0>11/0/0/0/39>A1 -0.425395 0.855715 -0.294603 8',
    answer: ask => import('./land/verb').then(m => m.landformsVerb(ask)),
  }],
  gives: {
    landforms: { from: ['ground', 'crust', 'minerals', 'climate', 'waters'], open: async take => (await import('./land/forms')).formsFrom(take) },
    ground: { from: ['crust', 'changes', 'minerals', 'waters', 'climate'], open: async (take, universe?: UniverseAsked) =>
      (await import('./land/ground/face')).groundFromSetting(take, universe?.how.systems?.['planet.imaginedLand']) },
  },
  picture: {
    host: 'surface',
    async open(lease, take, universe) {
      const [{ surfaceLater }, { materialFrame }] = await Promise.all([
        import('../../../engine/render/matter/surface/picture.gpu'), import('./land/page/material'),
      ]);
      return surfaceLater(lease, take, materialFrame(), universe);
    },
  },
  fields: {
    order: -1,
    open: async () => {
      const [{ planetFields }, { layerFields }, { groundFields }, { reliefField }] = await Promise.all([
        import('../../../search/field/world/planet'),
        import('../../../search/field/world/layers'),
        import('../../../search/field/world/ground'),
        import('./land/relief'),
      ]);
      return [...planetFields, ...layerFields, ...groundFields, reliefField];
    },
  },
  views: [
    { order: 13, id: 'patches', label: 'Ground pages', sentence: 'Show the finest page there is at each hit.', scale: 'Hue advances 60 degrees per level. White is missing', live: true },
    { order: 18, id: 'material', label: 'Material', sentence: 'Show the dominant substance of the ground pages.', scale: 'One hue per substance, white where unknown', live: true },
    { order: 49, id: 'balls', label: 'Balls tested', sentence: 'Count balls reached by the body trace.' },
    { order: 50, id: 'air', label: 'Air steps', sentence: 'Count integration steps through the atmosphere.' },
    { order: 51, id: 'mist', label: 'Cloud steps', sentence: 'Count steps through local clouds and mist in the body trace.' },
    { order: 52, id: 'bounces', label: 'Bounces', sentence: 'Count reflected paths through air from glossy ground.' },
    { order: 53, id: 'part', label: 'Body path', sentence: 'Show the highest numbered part reached by the ray.', scale: ['None', 'Ball test', 'Point', 'Face', 'Land', 'Air', 'Cloud', 'Reflection'] },
  ],
  jobs: {
    atRest: async () => (await import('./living/prepare')).preparation,
    eager: ['rehearse', 'form', 'solve', 'crust', 'plate-history', 'dry-climate', 'charter', 'climate', 'feet', 'preview', 'district', 'page', 'patch', 'relief', 'deep', 'held'],
    first: 'charter',
    later: 'globe',
    topics: ['ground map', 'solved place'],
    open: async (group, takeFor) => {
      const [{ planetPlan }, work, { withPlaces }] = await Promise.all([import('./requests'), import('./land/page/work'), import('./land/page/with-places')]);
      const jobs = group === 'eager'
        ? { ...work.groundJobs, ...takeFor && { district: (await import('./land/page/district')).districtJob(takeFor) } }
        : await work.loadClimateJobs();
      return [{ id: planetPlan.id, jobs: Object.fromEntries(Object.entries<Job>(jobs).map(([name, job]) => [name, withPlaces(job)])) }];
    },
    news: async (topic, value) => {
      if (topic === 'solved place') {
        const { give } = await import('../../../makers/land/terrain/landforms/store');
        for (const { name, field } of (value as SolvedPlace).fields) give(name, field);
        return;
      }
      (await import('../../../makers/land/planet-sites/living/ground/relief')).takeMap(value as MapNote);
    },
  },
} satisfies Plug;
