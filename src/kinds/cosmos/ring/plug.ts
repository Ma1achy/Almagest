import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'rings',
  name: 'Rings of worlds',
  ticket: '10',
  reads: ['light'],
  world: {
    under: ['stars'],
    open: async host => (await import('./world')).ringWorld(host),
  },
} satisfies Plug;
