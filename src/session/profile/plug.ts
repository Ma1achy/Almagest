import type { ToolPlug as Plug } from '../plug/cards';
import type { MeasureRequest } from './measure';

export default {
  id: 'frame-times',
  name: 'Frame times',
  ticket: 'debug-profile',
  verbs: [
    { order: 8, name: 'fps', words: '', help: 'Show frame rate and frame time', example: 'fps',
      answer: async ({ live }) => {
        const numbers = live?.numbers();
        return { ok: true, value: { framesPerSecond: numbers?.framesPerSecond || null, pageMs: numbers?.pageMs ?? null } };
      } },
    { order: 9, name: 'stats', words: '[recording]', help: 'Show engine statistics or analyse a recording', example: 'stats before.json', photographExample: 'stats', needs: 'a recording', options: ['out'], byTool: true,
      answer: async () => ({ ok: false, error: { kind: 'usage', say: 'stats is answered by the tool' } }) },
    { order: 50, name: 'diff', words: 'first second', inputs: 'first:file second:file', help: 'Compare recorded medians against measured variation', example: 'diff before.json after.json', needs: 'two recordings', options: ['out'], byTool: true,
      answer: async () => ({ ok: false, error: { kind: 'usage', say: 'diff is answered by the tool' } }) },
    { order: 58, name: 'stamp', words: '', help: 'The clock and the number of every picture shown, from a page opened with ?stamp=1', example: 'stamp', needs: 'a page opened with ?stamp=1',
      answer: async (ask: MeasureRequest) => ask.measure ? (await ask.measure()).stamp()
        : { ok: false, error: { kind: 'usage', say: 'Open the page with ?stamp=1' } } },
    { name: 'spikes', words: '[over] [milliseconds]', inputs: 'action? milliseconds?:number:ms', actions: { over: [1, 1] }, example: 'spikes',
      help: 'The frames that came late, kept with those round them: how often, how long and the likely cause. spikes over MS sets what late is from then on. profile frame N draws one',
      answer: ({ args }) => import('./spikes.dev').then(m => m.spikes(args)) },
    { name: 'profile', words: 'cpu|frame|load|hot|diff [place]', inputs: 'action target? other?', actions: { cpu: [0, 0], frame: [0, 1], load: [0], hot: [0, 1], diff: [2, 2] },
      options: ['seconds', 'out', 'within'], devices: { cpu: ['soft', 'chip', 'screen'], frame: ['soft', 'chip', 'screen'], load: ['soft', 'chip', 'screen'], hot: ['soft', 'chip', 'screen'] }, example: 'profile frame',
      checks: [{ holds: ({ args: [action], flags }) => !flags.seconds || action === 'cpu', say: 'Use --seconds with profile cpu' }],
      help: 'One frame on one line of time (the last the worker answered, or a kept one by its number). Through the tool also: processor samples by function, an arrival, the files that run in every frame (hot), and two saved profiles compared',
      answer: ({ args }) => import('./frame-line.dev').then(m => m.frameLine(args)) },
  ],
} satisfies Plug;
