import type { Plug } from '../plug/contract';

export default {
  id: 'weather',
  name: 'Weather',
  ticket: 'weather',
  fields: { open: () => import('../../search/field-weather').then(m => m.weatherFields) },
} satisfies Plug;
