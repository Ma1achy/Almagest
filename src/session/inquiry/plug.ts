import type { Plug } from '../plug/contract';

export default {
  id: 'pixel-inspection', name: 'Pixel inspection', ticket: 'debug-pixel',
  reads: ['facts', 'web', 'ages', 'galaxy', 'births', 'planet', 'ground', 'climate', 'waters', 'weather', 'life', 'peoples', 'works', 'changes', 'worldPast', 'crust', 'minerals'],
  gives: { facts: {
    from: ['web', 'ages', 'galaxy', 'births', 'planet', 'ground', 'climate', 'waters', 'weather', 'life', 'peoples', 'works', 'changes', 'worldPast', 'crust', 'minerals'],
    open: async (take, universe) => (await import('./facts')).factsFace(take, universe),
  } },
  verbs: [{
    order: 35, name: 'pixel', words: 'X Y', inputs: 'x:integer:px y:integer:px', example: 'pixel 30 40 --why', options: ['why', 'triangle', 'steps'], flags: { triangle: 'number of a triangle of water' } as Readonly<Record<string, string>>,
    help: 'Inspect one pixel from the top left. Show the nearest parts first, their RGB contributions and the difference from the picture. The twin only locates geometry.',
    answer: async ({ visit, args, flags }) => visit?.tools ? visit.tools.pixel(args, flags) : { ok: false, error: { kind: 'usage', say: 'Open a visit first' } },
  }, {
    name: 'face', order: 38, words: 'list|read|map|diff [NAME] [PATH] [LAT LON]', inputs: 'action? name? path?', readsAll: true,
    example: 'face read climate 10 20 --address 10/273/448/247/0>11/0/0/0/39>A1',
    actions: { list: [0, 0], read: [1, 3], map: [2, 2], diff: [1, 4] },
    options: ['seed'],
    flags: { address: 'place address', cell: 'width of the spot in metres', days: 'days between the two dates', against: 'seed to compare with' },
    help: 'Read any face at a place: list them, read numbers in their units at a spot, map one number over the globe with its colour scale, or compare two dates or seeds.',
    answer: async ask => (await import('./face/verb')).faceVerbAsked(ask),
  }, {
    name: 'facts', order: 65, words: '[ADDRESS]', inputs: 'address?', example: 'facts 10/273/448/247/0',
    help: 'Read the name, tags and measured facts at an address or catalogue number. With no address, use the visit.',
    answer: async ask => (await import('./facts/verb')).factsVerb(ask, false),
  }, {
    name: 'world-view', words: '[causes on|off | depth BAR]', inputs: 'control? value?',
    help: 'Read or set the world causes panel and the pressure used for giant planet fields.',
    example: 'world-view depth 10',
    async answer({ visit, args }) {
      return visit?.worldView?.(args) ?? { ok: false, error: { kind: 'usage', say: 'Open a visit first' } };
    },
  }, {
    name: 'why', order: 66, words: '[X Y | ADDRESS] [READING]', inputs: 'address? reading?', example: 'why 10/273/448/247/0',
    help: 'Why a pixel, or a thing, page or body that is not to be seen, looks as it does: follow it through asked, chosen, made, uploaded, drawn, met by the light, lit, resolved and shown, up to the first step that fails, with its reason. With an address the dated causes of the place follow. Give a step or reading to start there.',
    answer: async ask => (await import('./follow/verb')).whyAsked(ask),
  }, {
    name: 'known', order: 66.5, words: '[SYMPTOM]', inputs: 'symptom?', example: 'known "the sea is white from orbit"',
    help: 'Faults that were met before, by what is to be seen: the check that names each, its cause, its mend and its test. With no words, all of them.',
    answer: async ({ args }) => {
      const { KNOWN, knownBy } = await import('./known');
      return { ok: true, value: { faults: args.length ? knownBy(args.join(' ')) : KNOWN } };
    },
  }],
} satisfies Plug;
