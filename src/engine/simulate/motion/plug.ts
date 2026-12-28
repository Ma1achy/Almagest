import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'body-motion',
  name: 'Motion and poses',
  ticket: 'body-motion',
  views: [
    { order: 22, id: 'poses', label: 'Poses and footholds', sentence: 'Draw bones, joints, footholds, targets and paths from the clock.', scale: 'White bones, green planted feet, amber swing, cyan targets, grey path', live: true, flat: true },
  ],
} satisfies Plug;
