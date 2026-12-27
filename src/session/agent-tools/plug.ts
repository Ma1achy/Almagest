import type { Plug } from '../plug/contract';

export default {
  id: 'agent-tools',
  name: 'Tools for agents',
  ticket: 'debug-agents',
  verbs: [
    { name: 'why-late', words: '', help: 'Why the picture is not done: what is missing, which job holds it, how long, and what it would change',
      example: 'why-late', flags: { all: 'flag' }, options: ['all'], answer: async ask => (await import('./why')).whyLate(ask) },
    { name: 'what', words: '[x y | name]', inputs: 'x?:string y?:string', help: 'What is at this pixel, or called so: address, level shown and wanted, record, the lines of code that decided it, what it waits for',
      example: 'what 640 400', answer: async ask => (await import('./what')).whatIsAt(ask) },
    { name: 'until', words: 'condition', help: 'Wait until the state holds, and say what changed meanwhile: late=0, chosen.ground>=100, or several with commas',
      example: 'until late=0 --within 30', options: ['within'], answer: async ask => (await import('./until')).until(ask) },
  ],
} satisfies Plug;
