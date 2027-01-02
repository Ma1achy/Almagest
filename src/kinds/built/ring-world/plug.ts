import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'ring-world',
  name: 'Ring worlds',
  ticket: 'bone-scene-looks',
  picture: { host: 'volume', open: async () => (await import('./part')).ringWorldHost() },
  world: { under: ['stars'], open: async () => (await import('./levels')).ringWorlds() },
} satisfies Plug;
