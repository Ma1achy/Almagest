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
    name: 'join-check', example: 'join-check --base main', byTool: true,
    flags: { base: 'branch or commit to compare', full: 'flag' },
    help: 'Check touched files, card loading, command startup, types and the tests that read the touched files against a base revision.',
    answer: async ({ flags }): Promise<Result<unknown, VerbFault>> => ({ ok: false, error: { kind: 'part-not-in-yet',
      what: `branch inspection through this visit. Run node tools/cli/inspect/join-check.mjs --base ${JSON.stringify(flags.base ?? 'main')}.` } }),
  }],
} satisfies Plug;
