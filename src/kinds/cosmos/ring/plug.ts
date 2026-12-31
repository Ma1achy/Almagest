import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'ring',
  name: 'Rings of planets',
  ticket: 'bone-scene-looks',
  jobs: async () => [(await import('./jobs')).ringJobs],
  picture: { host: 'volume', open: async () => (await import('./sheets/part')).sheetHost() },
  world: { under: ['systems'], open: async host => (await import('./sheets/world')).ringWorld(host) },
} satisfies Plug;
