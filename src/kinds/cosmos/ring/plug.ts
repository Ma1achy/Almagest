import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'ring-light',
  name: 'Light of rings',
  ticket: '10',
  reads: ['light'],
  world: {
    under: ['stars'],
    open: async host => (await import('./world')).ringWorld(host),
  },
} satisfies Plug;
