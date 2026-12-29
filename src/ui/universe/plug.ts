import type { Plug } from '../../session/plug/contract';

export default {
  id: 'universe-recipe',
  name: 'Universe recipe',
  ticket: 'recipe',
  gives: {
    recipe: {
      open: async (_take, universe) => (await import('../../session/field/recipe-face')).recipeFace(universe),
    },
  },
  verbs: [{
    order: 63, name: 'recipe', words: '[show|compare] [seed]', inputs: 'action? seed?:integer',
    actions: { show: [0, 0], compare: [0, 1] },
    options: ['change'],
    help: 'Show the universe recipe and expansion cosmology, or compare one seed under different expansion with --change',
    example: 'recipe show',
    answer: async ask => (await import('../../session/field/recipe-face')).recipeAsked(ask),
  }],
} satisfies Plug;
