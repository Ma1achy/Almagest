import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'birth-disc',
  name: 'Discs about young stars',
  ticket: 'system-births',
  jobs: async () => [(await import('./volume/jobs')).discJobs],
  picture: { host: 'volume', open: async () => (await import('./volume/part')).birthHost() },
  world: { under: ['stars'], open: async host => (await import('./volume/world')).discWorld(host) },
} satisfies Plug;
