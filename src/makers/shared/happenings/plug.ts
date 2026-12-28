import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'world-events',
  name: 'Happenings',
  ticket: 'happenings',
  verbs: [{
    order: 37, name: 'happenings', words: '[now|span|next|last|kinds] [hour|day|year|seconds|kind]',
    actions: { now: [0, 0], span: [0, 1], next: [0, 1], last: [0, 1], kinds: [0, 0] },
    help: 'What happens on this world or star, and when: eclipses, tides, quakes, eruptions, falls, novae, the lives of its stars and worlds, and galaxies that join',
    example: 'happenings kinds', photographExample: 'happenings next eclipse', needs: 'a visited star (go star)', options: ['here'],
    answer: ({ page }) => page!('happenings'),
  }],
} satisfies Plug;
