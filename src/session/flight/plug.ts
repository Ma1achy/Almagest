import type { Plug } from '../plug/contract';

export default {
  id: 'flight-steer',
  name: 'Flight and navigation',
  ticket: 'flight',
  verbs: [
    { order: 1, name: 'goto', words: 'NAME or ADDRESS', inputs: 'destination', help: 'Go to a scene, body, place or address', example: 'goto galaxy', photographExample: 'goto spiral', needs: 'a visited star (go star)', options: ['within'],
      answer: ({ page }) => page!('goto') },
    { order: 2, name: 'tp', words: 'X [Y Z]', inputs: 'X:number:m-or-scene Y?:number:m-or-scene Z?:number:m-or-scene', help: 'Move in scene units or system metres', example: 'tp 1 2 3',
      answer: ({ page }) => page!('tp') },
    { order: 4, name: 'speed', words: '[speed]', inputs: 'speed?:number:ratio', help: 'Set flight speed from 0.001 to 50', example: 'speed 2',
      answer: ({ page }) => page!('speed') },
    { order: 17, name: 'where', words: '', help: 'Read location and address', example: 'where',
      answer: ({ page }) => page!('where') },
    { order: 18, name: 'go', words: 'place|address|latitude longitude [height]|galaxy [X Y]', inputs: 'destination|latitude:number:deg longitude?:number:deg height?:number:m',
      help: 'Visit a place or land. On the bare page, go galaxy leaves a star, or flies to the galaxy at X Y pixels or to the widest in the picture. --arrive answers on arrival, before all detail is there',
      example: 'go star', photographExample: 'go two-suns', options: ['height', 'within', 'arrive'],
      answer: ({ page }) => page!('go') },
    { order: 19, name: 'turn', words: 'dx [dy]', inputs: 'dx:number:px dy?:number:px', help: 'Drag the view in pixels', example: 'turn 20 -10', options: ['within'],
      answer: ({ page }) => page!('turn') },
    { order: 20, name: 'lens', words: 'factor', inputs: 'factor:number:ratio', help: 'Zoom by a positive ratio', example: 'lens 1.2', options: ['within'],
      answer: ({ page }) => page!('lens') },
    { order: 21, name: 'orbit', words: '[body]', help: 'Orbit here or travel to a body', example: 'orbit', options: ['within'],
      answer: ({ page }) => page!('orbit') },
    { order: 22, name: 'walk', words: '', help: 'Walk on the ground here', example: 'walk', needs: 'a visited star (go star)', options: ['within'],
      answer: ({ page }) => page!('walk') },
  ],
} satisfies Plug;
