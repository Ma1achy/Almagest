import type { Plug } from '../plug/contract';

export default {
  id: 'things',
  name: 'Plants and stones',
  ticket: 'thing-levels',
  world: { open: host => import('./crew').then(m => m.pageThings(host.wake)) },
  fields: { open: () => import('../../search/field/world/things').then(m => m.thingFields) },
  jobs: {
    fallback: true,
    open: async () => {
      const [{ WORLD_KINDS }, { thingJobs }] = await Promise.all([import('../../kinds/shared/registry/world'), import('../../kinds/shared/registry/thing-jobs')]);
      return thingJobs(WORLD_KINDS);
    },
  },
} satisfies Plug;
