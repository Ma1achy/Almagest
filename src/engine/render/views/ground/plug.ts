import type { ToolPlug as Plug } from '../../../../session/plug/cards';

export default {
  id: 'ground-checks', name: 'Ground checks', ticket: 'debug-views',
  views: [
    { order: 68.1, id: 'cracks', aliases: ['gaps'], label: 'Cracks in the ground', sentence: 'Mark gaps between pages and pixels whose ray went through the ground.', scale: 'Black closed, bright open, in pixels', bare: true,
      onBare: ({ heat }) => ({ look: { what: 'ground', ground: 'cracks', unit: 'px', range: [0, 2], colours: heat } }) },
    { order: 68.2, id: 'light-seams', label: 'Light across borders', sentence: 'Show how far the light jumps where a page, a level or a facet ends.', scale: 'Black none, pink a twentieth, yellow a tenth of the mean light or more', bare: true,
      onBare: ({ heat }) => ({ look: { what: 'ground', ground: 'light-seams', unit: 'share of the mean light', range: [0, .1], colours: heat } }) },
    { order: 68.3, id: 'shaded-by', label: 'Ground that hides the sun', sentence: 'Show by how many levels the page that hides the sun is wider than the page seen.', scale: 'Dark 0, yellow 1, red 2, white 3 or more, magenta a page without relief', bare: true,
      onBare: { look: { what: 'ground', ground: 'shaded-by', unit: 'levels', range: [0, 3], colours: ['#202834', '#ffd740', '#ff3930', '#ffffff'] } } },
    { order: 68.4, id: 'ground-faults', label: 'Faults of the ground', sentence: 'Mark the places found by inspect ground on the light picture.', scale: 'Blue light, yellow seams, red cracks', bare: true,
      onBare: { look: { what: 'ground', ground: 'ground-faults', over: true, unit: 'kind', range: [0, 2], colours: ['#3f7fd0', '#ffd740', '#ff3930'] } } },
    { order: 19.1, id: 'ground-sun', label: 'Sunlight on the ground', sentence: 'Show the light that the ground sends on from the sun alone.', bare: true, onBare: { part: 'sun' } },
    { order: 19.2, id: 'ground-sky', label: 'Skylight on the ground', sentence: 'Show the light that the ground sends on from the open sky alone.', bare: true, onBare: { part: 'sky' } },
    { order: 19.3, id: 'ground-back', label: 'Light from the ground around', sentence: 'Show the light that the ground around sends back onto the ground.', bare: true, onBare: { part: 'ground' } },
    { order: 19.4, id: 'ground-colour', label: 'Colour of the ground', sentence: 'Show the ground as if the sun stood square to it everywhere.', bare: true, onBare: { part: 'colour' } },
    { order: 20.1, id: 'hill-shadow', label: 'Shadow of the ground', sentence: 'Show a white card behind the hills and the relief that hide the sun.', scale: 'White in the sun, black in the shade', bare: true, onBare: { part: 'terrain shade' } },
    { order: 20.2, id: 'thing-shadow', label: 'Shadow of things', sentence: 'Show a white card behind the things that hide the sun.', scale: 'White in the sun, black in the shade', bare: true, onBare: { part: 'thing shade' } },
  ],
} satisfies Plug;
