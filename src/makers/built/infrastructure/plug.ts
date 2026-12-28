import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'infrastructure',
  name: 'Infrastructure',
  ticket: 'infrastructure',
  onlyWith: 'peoples',
  fields: { open: () => import('../../../search/field/world/infrastructure').then(m => m.infrastructureFields) },
} satisfies Plug;
