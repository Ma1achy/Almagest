import type { ToolPlug as Plug } from '../../../../session/plug/cards';

export default {
  id: 'hole-picture',
  name: 'Black holes in the light picture',
  ticket: 'black-holes',
  reads: ['lens'],
  picture: { host: 'body', open: async (lease, take) => (await import('./host.gpu')).openHoles(lease, take) },
  world: { under: ['stars'], open: async () => (await import('./level')).holeWorld() },
} satisfies Plug;
