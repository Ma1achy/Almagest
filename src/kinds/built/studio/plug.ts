import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'studio',
  name: 'Studio walls',
  ticket: 'bone-scene-looks',
  picture: { host: 'volume', open: async () => (await import('./part')).studioHost() },
  world: { under: ['stars'], open: async () => (await import('./levels')).studios() },
} satisfies Plug;
