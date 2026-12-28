import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'route-costs',
  name: 'Route costs',
  ticket: 'debug-bench',
  verbs: [{
    order: 13, name: 'bench', words: 'ROUTE', inputs: 'route', example: 'bench list', options: ['size', 'out', 'within'],
    flags: { runs: 'whole runs', against: 'earlier bench JSON file' },
    help: 'Measure a fixed route standing still and flying. Use list, all, or a place such as galaxy. Compare repeated runs with --against.',
    answer: ({ page }) => page!('bench'),
  }],
} satisfies Plug;
