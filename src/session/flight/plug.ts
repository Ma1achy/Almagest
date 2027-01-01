import type { Plug } from '../plug/contract';

export default {
  id: 'flight-steer',
  name: 'Flight and navigation',
  ticket: 'flight',
  verbs: [
    { order: 64, name: 'shots', words: '[NAME | check [NAME…]]', inputs: 'action? name?', help: 'Read a named picture record or list them. Use shots check [NAME…] on the twin to check addresses and eye clearance.', example: 'shots', options: ['within'],
      async answer({ args: [name, extra] }) {
        if (name === 'check' || extra !== undefined) return { ok: false, error: { kind: 'usage', say: 'Use shots check [NAME] through the command line or MCP' } };
        const shots = Object.entries((await import('./shots.json')).default).map(([name, shot]) => ({ name, ...shot }));
        if (name === undefined) return { ok: true, value: { shots } };
        const shot = shots.find(shot => shot.name === name);
        return shot ? { ok: true, value: { shots: [shot] } } : { ok: false, error: { kind: 'usage', say: 'Unknown shot ' + name + '. Run shots for the names' } };
      },
    },
    { order: 2, name: 'tp', words: 'X [Y Z]', inputs: 'X:number:m-or-scene Y?:number:m-or-scene Z?:number:m-or-scene', help: 'Move in scene units or system metres', example: 'tp 1 2 3',
      answer: ({ page }) => page!('tp') },
    { order: 4, name: 'speed', words: '[speed]', inputs: 'speed?:number:ratio', help: 'Set flight speed from 0.001 to 50', example: 'speed 2',
      answer: ({ page }) => page!('speed') },
    { order: 17, name: 'where', words: '', help: 'Read location and address', example: 'where',
      answer: ({ page }) => page!('where') },
    { order: 18, name: 'go', words: 'place|address|latitude longitude [height]|galaxy [X Y]', inputs: 'destination|latitude:number:deg longitude?:number:deg height?:number:m',
      help: 'Fly to a named design, an address or a catalogue number. Distance is from the centre, height is above ground and lens is the vertical field of view. Stand is a place within a galaxy, looking at its centre. Use --arrive to jump there without waiting for detail. Go star or go galaxy with X Y picks from the picture.',
      example: 'go 10/273/448/247/0>11/0/0/0/39>A1 --lens 45 --at 0 --arrive', options: ['height', 'within', 'rays', 'arrive', 'distance', 'lens', 'aim', 'at', 'ticks', 'spot', 'stand'],
      answer: ({ page }) => page!('go') },
    { order: 18, name: 'expect', words: 'address', inputs: 'destination', help: 'Have a place made ahead behind all other work, as typing its address into the console does, with the options that go would have',
      example: 'expect 10/273/448/247/0>11/0/0/0/39>A1 --height 2 --spot 10,20', options: ['height', 'distance', 'lens', 'aim', 'at', 'ticks', 'spot'],
      answer: ({ page }) => page!('expect') },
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
