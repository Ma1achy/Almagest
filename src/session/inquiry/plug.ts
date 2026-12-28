import type { Plug } from '../plug/contract';

export default {
  id: 'pixel-inspection', name: 'Pixel inspection', ticket: 'debug-pixel',
  verbs: [{
    order: 35, name: 'pixel', words: 'X Y', inputs: 'x:integer:px y:integer:px', example: 'pixel 30 40 --why', options: ['why'],
    help: 'Inspect one pixel from the top left. Show the nearest parts first, their RGB contributions and the difference from the picture. The twin only locates geometry.',
    answer: ({ page }) => page!('pixel'),
  }],
} satisfies Plug;
