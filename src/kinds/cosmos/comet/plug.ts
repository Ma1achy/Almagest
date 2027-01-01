import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'comet-tails',
  name: 'Tails of comets',
  ticket: 'small-bodies',
  jobs: async () => [(await import('./jobs')).tailJobs],
  picture: { host: 'volume', open: async () => (await import('./part')).tailHost() },
  world: { under: ['stars'], open: async host => (await import('./world')).tailWorld(host) },
} satisfies Plug;
