import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'plume',
  name: 'Fire of engines',
  ticket: 'real-craft',
  picture: { host: 'volume', open: async () => (await import('./part')).plumeHost() },
  jobs: async () => [(await import('./jobs')).plumeJobs],
  world: { under: ['stars'], open: async () => (await import('./world')).plumes() },
} satisfies Plug;
