import type { Plug } from '../plug/contract';

export default {
  id: 'frame-times',
  name: 'Frame times',
  ticket: 'debug-profile',
  verbs: [{
    name: 'spikes', words: '[over] [milliseconds]', inputs: 'action? milliseconds?:number:ms', actions: { over: [1, 1] }, example: 'spikes',
    help: 'The frames that came late, kept with those round them: how often, how long and the likely cause. spikes over MS sets what late is from then on. profile frame N draws one',
    answer: ({ args }) => import('./spikes').then(m => m.spikes(args)),
  }, {
    name: 'profile', words: 'cpu|frame|load|hot|diff [place]', inputs: 'action target? other?', actions: { cpu: [0, 0], frame: [0, 1], load: [0], hot: [0, 1], diff: [2, 2] },
    options: ['seconds', 'out', 'within'], example: 'profile frame',
    help: 'One frame on one line of time (the last the worker answered, or a kept one by its number). Through the tool also: processor samples by function, an arrival, the files that run in every frame (hot), and two saved profiles compared',
    answer: ({ args }) => import('./frame-line').then(m => m.frameLine(args)),
  }],
} satisfies Plug;
