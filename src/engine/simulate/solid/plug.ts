import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'solid-contact',
  name: 'Solid shapes and collisions',
  ticket: 'solid-contact',
  views: [
    { order: 21, id: 'collisions', label: 'Collisions', sentence: 'Draw the solid shapes and the sweep of a body among them.', scale: 'Shapes cyan, sweep green or red on contact', live: true, flat: true },
  ],
  verbs: [
    { order: 40, name: 'physics', words: '[orbits|ground|light [x y]|ray [x y]|frames|shapes|sweep dx dy dz|motion body]', inputs: 'action? x?:number:px-or-m y?:number:px-or-m z?:number:m',
      actions: { ground: [0, 0], light: [0, 2], shapes: [0, 0], sweep: [3, 3], frames: [0, 0], orbits: [0, 0], ray: [0, 2], motion: [1, 1] },
      help: 'Inspect orbits, frames and a body\'s motion at a clock time, light at a pixel or a sweep in ground metres', example: 'physics motion quadruped --at 2', photographExample: 'physics orbits --at 3600', options: ['at', 'out'],
      answer: ({ page }) => page!('physics') },
  ],
} satisfies Plug;
