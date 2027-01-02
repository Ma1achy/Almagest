import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'nebula-edge',
  name: 'Lit edge of a cloud',
  ticket: 'nebulae',
  jobs: async () => [(await import('./edge/jobs')).edgePlaneJobs],
} satisfies Plug;
