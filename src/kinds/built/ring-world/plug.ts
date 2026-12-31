import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'ring-world',
  name: 'Ring worlds',
  ticket: 'bone-scene-looks',
  picture: { host: 'volume', open: async () => (await import('./part')).ringWorldHost() },
  world: { under: ['systems'], open: async () => (await import('./world')).ringWorlds() },
} satisfies Plug;
