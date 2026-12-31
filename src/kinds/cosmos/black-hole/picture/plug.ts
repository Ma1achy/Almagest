import type { ToolPlug as Plug } from '../../../../session/plug/cards';

export default {
  id: 'hole-picture',
  name: 'Black holes in the light picture',
  ticket: 'black-holes',
  picture: { host: 'body', open: async lease => (await import('./host.gpu')).openHoles(lease) },
  world: { under: ['stars'], open: async () => (await import('./level')).holeWorld() },
} satisfies Plug;
