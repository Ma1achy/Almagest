import type { Plug } from '../../../../session/plug/contract';

export default {
  id: 'galaxy-laws',
  name: 'Galaxy laws',
  ticket: 'galaxy-laws',
  fields: {
    open: async () => {
      const [{ galaxyFields }, { nebulaFields }] = await Promise.all([
        import('../../../../search/field/space/galaxy'),
        import('../../../../search/field/space/nebula'),
      ]);
      return [...galaxyFields, ...nebulaFields];
    },
  },
  views: [
    { order: 1, id: 'dust', label: 'Dust depth', sentence: 'Show optical depth through the foreground.', scale: 'Inferno from 0, half colour at ln(2)/0.55', mode: 1 },
    { order: 2, id: 'transmission', label: 'Transmission', sentence: 'Show the fraction of light reaching the eye in each band.', scale: 'Black 0 to white 1', mode: 2 },
    { order: 3, id: 'lod', label: 'Level of detail', sentence: 'Show the first dust level against the light.', scale: 'Blue 0, green 1, amber 2, pink 3 or more', mode: 3 },
    { order: 5, id: 'scattering', label: 'Scattering', sentence: 'Show scattered light alone.', scale: 'Display black 0 to white 1', mode: 6 },
    { order: 6, id: 'population', label: 'Stellar population', sentence: 'Show which kind of star each point stands for.', scale: 'One hue per stellar archetype', mode: 4 },
    {
      order: 8, id: 'volume', label: 'Volume cells',
      sentence: 'Draw the cells the march reads. Late ones are counted apart.',
      scale: 'Red for the largest through green to violet for the finest, with a key', channel: 'dust',
      aliases: ['missing']
    },
    { order: 9, id: 'gas', label: 'Gas cells', sentence: 'Draw the cells that hold gas.', scale: 'Red for the largest through green to violet for the finest, with a key', channel: 'gas' },
    {
      order: 10, id: 'ionised', label: 'Ionised gas cells', sentence: 'Draw the cells that hold ionised regions.',
      scale: 'Red for the largest through green to violet for the finest, with a key', channel: 'ionised'
    },
    {
      order: 11, id: 'stars', label: 'Star cells', sentence: 'Draw the cells the near stars come from.',
      scale: 'Red for the largest through green to violet for the finest, with a key', channel: 'stars'
    },
    { order: 30, id: 'clouds', label: 'Clouds', sentence: 'Count cloud records read from march lists.' },
    { order: 31, id: 'regions', label: 'Gas regions', sentence: 'Count ionised region records read from march lists.' },
    { order: 32, id: 'shells', label: 'Shells', sentence: 'Count shell records read from march lists.' },
    { order: 33, id: 'nebulae', label: 'Planetary nebulae', sentence: 'Count planetary nebula records read from march lists.' },
    { order: 34, id: 'clusters', label: 'Clusters', sentence: 'Count cluster records read from march lists.' },
    { order: 35, id: 'sums', label: 'Grouped regions', sentence: 'Count records of unresolved regions read from march lists.' },
  ],
  verbs: [{
    name: 'galaxy-laws', calculates: true, words: 'at|field', inputs: 'action record x y z?', actions: { at: [4, 4], field: [3, 4] }, example: 'galaxy-laws at milky-way 8.2 0 0',
    help: 'What a galaxy has at a place in kpc (at RECORD X Y Z), or one quantity on a slice (field RECORD QUANTITY face|edge [cells])',
    answer: async ({ args }) => {
      const { galaxyLawsAsk, sayLawsError } = await import('./fields'), answer = galaxyLawsAsk(args);
      return answer.ok ? answer : { ok: false, error: { kind: 'usage', say: sayLawsError(answer.error) } };
    },
  }],
} satisfies Plug;
