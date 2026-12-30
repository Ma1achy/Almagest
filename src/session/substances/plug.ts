import type { ToolPlug as Plug } from '../plug/cards';

export default {
  id: 'stuffs',
  name: 'Stuffs',
  ticket: 'stuffs',
  changes: async () => (await import('./edits')).patternChanges,
  reads: ['substances', 'minerals', 'climate', 'waters', 'life', 'ground', 'changes'],
  jobs: async takeFor => (await import('../../engine/render/matter/surface/deposit-jobs')).depositJobs(takeFor),
  gives: {
    substances: { from: ['minerals', 'climate', 'waters', 'life', 'ground', 'changes'], open: async (take, { seed }) => (await import('./catalogue')).catalogue(seed, take) },
  },
  fields: { science: 'physics', open: async () => (await import('./field')).materialFields },
  doctor: async ({ address }) => {
    const { placeParts } = await import('../../universe/address/place-key');
    const place = address && placeParts(address);
    return place && place.ok && place.value.ground
      ? { of: 'material target', state: 'healthy', says: 'A ground tile is selected. Read its material or edit the pattern on this body.', next: 'stuff here' }
      : { of: 'material target', state: 'late', says: 'Select a ground tile to sample its material.', next: 'stuff sheet' };
  },
  verbs: [{
    name: 'stuff', calculates: true, options: ['why'], words: 'list [KIND or TEXT]|show NAME|recipe NAME|set NAME LAYER FIELD VALUE|sheet [VIEW]|slant [VIEW]|here', inputs: 'action name? layer? field? value?', actions: { list: [0], set: [4, 4], show: [1], recipe: [1], sheet: [0, 1], slant: [0, 1], here: [0, 0] }, example: 'stuff show steel',
    help: 'List substances, read their properties and sources, inspect a recipe, its rock sections and sound, or get the live shader and buffers for a material sheet or 960x600 standing-height slanted view in metres. Add --why to a sheet or slant view to count material hashes per pixel after the RGB values. Use stuff set shingle pieces spacingM 0.08 on a body. Use here for the ground or sheet endless for 48 places on the body.',
    answer: async ask => {
      const { args } = ask;
      if (args[0] === 'set') return (await import('./adjust')).adjust(ask);
      if (args[0] === 'here' || (args[0] === 'sheet' && args[1] === 'endless'))
        return (await import('./places.dev')).places(ask, args[0] === 'sheet');
      if (args[0] === 'sheet') return (await import('./sheet.dev')).sheetAt(ask);
      if (args[0] === 'slant') return (await import('./sheet.dev')).slantAt(ask);
      if (args[0] === 'recipe') return (await import('./recipe')).recipeOf(args.slice(1).join(' '), ask);
      const told = (await import('./verb')).stuffAsked(args);
      if (told.ok) return told;
      const { error } = told;
      return { ok: false, error: { kind: 'usage', say: error.kind === 'unknown-stuff' ? `No stuff '${error.id}'. Use stuff list TEXT` : `stuff has no '${error.action}'. Use list or show` } };
    },
  }],
} satisfies Plug;
