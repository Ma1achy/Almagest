import type { MapNote } from '../../../makers/land/planet-sites/living/ground/relief';
import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'planet',
  name: 'Planets and ground',
  ticket: 'planet-levels',
  fields: {
    order: -1,
    open: async () => {
      const [{ planetFields }, { layerFields }, { groundFields }] = await Promise.all([
        import('../../../search/field/world/planet'),
        import('../../../search/field/world/layers'),
        import('../../../search/field/world/ground'),
      ]);
      return [...planetFields, ...layerFields, ...groundFields];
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
    eager: ['page', 'patch', 'deep', 'held'],
    topics: ['ground map'],
    open: async group => {
      const [{ planetPlan }, work] = await Promise.all([import('./requests'), import('./land/page/work')]);
      return [{ id: planetPlan.id, jobs: group === 'eager' ? work.groundJobs : await work.loadClimateJobs() }];
    },
    news: async (_topic, value) => {
      (await import('../../../makers/land/planet-sites/living/ground/relief')).takeMap(value as MapNote);
    },
  },
} satisfies Plug;
