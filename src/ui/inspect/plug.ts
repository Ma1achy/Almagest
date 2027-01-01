import type { Result } from '../../core/result';
import type { Plug, VerbFault } from '../../session/plug/contract';

export default {
  id: 'joining-inspection', name: 'Joining inspection', ticket: '113',
  verbs: [{
    name: 'joined', words: '[MATCH]', inputs: 'match?', example: 'joined --full',
    flags: { full: 'flag', live: 'flag' },
    help: 'List registered systems and face readers. Use --full for every system and face, or --live for who has asked whom on this page so far.',
    answer: async (ask): Promise<Result<unknown, VerbFault>> => ask.visit?.inspection?.joined(ask)
      ?? { ok: false, error: { kind: 'usage', say: 'Open a visit and ask joined again.' } },
  }, {
    name: 'census', words: 'QUESTION', inputs: 'question', example: 'census "facts" --worlds 2',
    options: ['seed'],
    flags: { worlds: 'number of generated worlds', galaxy: 'catalogue galaxy address', stars: 'maximum number of stars to search',
      radius: 'search radius in parsecs', tag: 'world catalogue tag', value: 'path in the answer', trace: 'question for the first missing link', full: 'flag' },
    help: 'Ask an addressed verb or field ID across generated worlds. Use {world} where the question requires an explicit address. Use --tag to choose worlds and --trace to investigate empty answers.',
    answer: async (ask): Promise<Result<unknown, VerbFault>> => ask.visit?.inspection?.census(ask)
      ?? { ok: false, error: { kind: 'usage', say: 'Open a visit and ask census again.' } },
  }, {
    name: 'late', words: '[start|stop|page]', inputs: 'action?', actions: { start: [0, 0], stop: [0, 0], page: [0, 0] },
    flags: { full: 'flag' }, example: 'late start',
    help: 'Record question time and bytes. Read the slowest questions and measured page work over 16 ms with late page.',
    answer: async (ask): Promise<Result<unknown, VerbFault>> => ask.visit?.inspection?.late(ask)
      ?? { ok: false, error: { kind: 'usage', say: 'Open a visit and use late start.' } },
  }, {
    name: 'beside', words: 'VIEW', inputs: 'view', example: 'beside bare --old 1 --new 2',
    flags: { old: 'old album number, PNG or revision', new: 'new album number, PNG or revision' },
    help: 'Compare two pictures. Read luminance, form, contrast and edges from fine to coarse scales.',
    answer: async (ask): Promise<Result<unknown, VerbFault>> => ask.visit?.inspection?.beside(ask)
      ?? { ok: false, error: { kind: 'usage', say: 'Open a visit and ask beside again.' } },
  }, {
    name: 'capture', words: '[NAME]', inputs: 'name?', example: 'capture meadow', needs: 'a light picture', on: ['soft', 'chip', 'screen'],
    options: ['out'], flags: { zip: 'flag', part: 'buffer:offset:count in bytes', end: 'flag' },
    help: 'Keep the buffers, shaders and state of the light of this moment, to be drawn again off the chip with replay. From the command line it writes a folder. On the page, --zip saves one file.',
    answer: async ({ visit, args, flags }): Promise<Result<unknown, VerbFault>> => visit?.tools ? visit.tools.capture(args, flags)
      : { ok: false, error: { kind: 'usage', say: 'Open a visit first' } },
  }, {
    name: 'replay', words: 'FOLDER [X Y]', inputs: 'folder x?:integer:px y?:integer:px', example: 'replay capture-meadow 480 300', byTool: true, on: ['twin', 'soft', 'chip', 'screen'],
    options: ['out'], flags: { leave: 'solids, volumes, lamps or far, with commas', reads: 'flag', round: 'whole number of the round of rays', area: 'x,y,width,height in pixels' },
    help: 'Draw a captured light again on the processor by the shaders of the page: the picture, an area of it or one pixel, with parts left out, and with the reads of the volume store counted.',
    answer: async (): Promise<Result<unknown, VerbFault>> => ({ ok: false, error: { kind: 'usage', say: 'replay runs on the processor of the command line: node tools/cli/almagest.mjs replay FOLDER' } }),
  }, {
    name: 'inspect', order: 35.5, words: 'ground [all|cracks|seams|light|next] | kinds | pattern files... | pictures files...', inputs: 'what part?', example: 'inspect ground cracks --most 5',
    flags: { most: 'how many of the worst places to list', before: 'an earlier picture of the view, or the folder that holds them' }, options: ['size', 'within', 'out'], on: ['soft', 'chip', 'screen'],
    help: 'Measure faults of the ground in the picture: gaps, steps across pages and levels in height, slope and light, dark dots on lit ground, and light that cannot be. Lists the worst places with pixel, page address and levels. Use next to turn the eye to them one by one. With kinds, say of each pixel whether it shows ground, water, a thing or sky; look --kinds saves that beside its picture, and pictures reads it. With pattern, find light that repeats by 2, 4, 8 or 16 pixels in saved pictures, lone black and white squares, and black pieces that end on one row or column. With pictures, judge saved pictures of a visit by all these finders and by what the visit said of itself, and with before tell which faults are new.',
    answer: async ({ visit, args: [what, ...args], flags }): Promise<Result<unknown, VerbFault>> => what === 'kinds' ? visit?.tools?.kinds() ?? { ok: false, error: { kind: 'usage', say: 'Open a visit first' } }
      : what !== 'ground' ? { ok: false, error: { kind: 'usage', say: 'Use inspect ground or kinds' } }
      : visit?.tools?.ground(args, flags) ?? { ok: false, error: { kind: 'usage', say: 'Open a visit first' } },
  }, {
    name: 'join-check', example: 'join-check --base main', byTool: true,
    flags: { base: 'branch or commit to compare', full: 'flag' },
    help: 'Check touched files, card loading, command startup, types and the tests that read the touched files against a base revision.',
    answer: async ({ flags }): Promise<Result<unknown, VerbFault>> => ({ ok: false, error: { kind: 'part-not-in-yet',
      what: `branch inspection through this visit. Run node tools/cli/inspect/join-check.mjs --base ${JSON.stringify(flags.base ?? 'main')}.` } }),
  }],
} satisfies Plug;
