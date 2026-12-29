import type { Plug } from '../plug/contract';

export default {
  id: 'world-climate',
  name: 'Climate',
  ticket: 'climate',
  fields: { open: () => import('../../search/field-climate').then(m => m.climateFields) },
} satisfies Plug;
