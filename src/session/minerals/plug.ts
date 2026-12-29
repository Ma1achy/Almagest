import type { Plug } from '../plug/contract';

export default {
  id: 'minerals',
  name: 'Minerals and elements',
  ticket: 'minerals',
  fields: { open: () => import('../../search/field-minerals').then(m => [...m.planetMineralFields, ...m.groundMineralFields]) },
} satisfies Plug;
