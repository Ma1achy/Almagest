import type { Plug } from '../plug/contract';

export default {
  id: 'small-bodies',
  name: 'Small bodies',
  ticket: 'small-bodies',
  fields: { open: () => import('../../search/field-small').then(m => m.smallBodyFields) },
} satisfies Plug;
