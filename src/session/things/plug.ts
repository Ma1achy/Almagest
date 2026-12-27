import type { Plug } from '../plug/contract';

export default {
  id: 'things',
  name: 'Plants and stones',
  ticket: 'thing-levels',
  world: { open: host => import('./crew').then(m => m.pageThings(host.wake)) },
} satisfies Plug;
