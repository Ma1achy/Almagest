import type { ToolPlug as Plug } from '../../../../session/plug/cards';

export default {
  id: 'giant-planets',
  name: 'Giant planets',
  ticket: 'bone-scene-looks',
  jobs: async () => [(await import('./jobs')).giantJobs],
  picture: { host: 'volume', open: async () => (await import('./globe/part')).giantHost() },
  world: { under: ['systems'], open: async host => (await import('./globe/world')).giantWorld(host) },
} satisfies Plug;
