import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'solid-contact',
  name: 'Solid shapes and collisions',
  ticket: 'solid-contact',
  reads: ['contact', 'ground', 'things', 'waters', 'changes'],
  gives: { contact: { from: ['things', 'waters', 'changes'], open: take => import('./face').then(m => m.openContact(take)) } },
  jobs: async takeFor => (await import('./underfoot')).waterJobs(takeFor),
  views: [
    { order: 21, id: 'collisions', label: 'Collisions', sentence: 'Draw the solid shapes and the sweep of a body among them.', scale: 'Shapes cyan, sweep green or red on contact', live: true, flat: true },
  ],
  verbs: [
    { order: 40, name: 'physics', words: '[orbits|ground|light [x y]|ray [x y]|frames|shapes|sweep dx dy dz|sweep-at address x y z dx dy dz radius|motion body]', inputs: 'action? x?:number:px-or-m y?:number:px-or-m z?:number:m',
      actions: { ground: [0, 0], light: [0, 2], shapes: [0, 0], sweep: [3, 3], 'sweep-at': [8, 8], frames: [0, 0], orbits: [0, 0], ray: [0, 2], motion: [1, 1] },
      help: 'Inspect orbits, frames and a body\'s motion at a clock time, light at a pixel or a sweep in ground metres', example: 'physics motion quadruped --at 2', photographExample: 'physics orbits --at 3600', options: ['at', 'out'],
      checks: [{ holds: ({ args: [action, ...at] }) => !['light', 'ray'].includes(action!) || at.length !== 1 && at.every(x => Number.isSafeInteger(+x) && +x >= 0), say: 'Give integer pixel coordinates X Y' }],
      answer: ask => ask.args[0] === 'sweep-at' ? import('./sweep-verb').then(m => m.sweepVerb(ask)) : ask.page!('physics') },
  ],
} satisfies Plug;
