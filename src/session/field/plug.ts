import type { Plug } from '../plug/contract';

export default {
  id: 'field-grid', name: 'Field samples', ticket: 'debug-grid',
  fields: { open: () => import('../../search/field/space/light').then(m => m.lightFields) },
  verbs: [{
    order: 47, name: 'dump', words: 'galaxy|web|world [address]|chosen|queue|spaces|bodies|system', inputs: 'kind address?',
    help: 'Read engine records or sample a field. Use a catalogue number or here. Galaxy in kpc (gas, HI, H2, dust, turbulence, light), web in Mpc (density), world on unit directions (height, materials). Use --level for ground.',
    options: ['fields', 'region', 'level', 'grid', 'as', 'out'], example: 'dump web --grid 3 --fields density',
    answer: async ({ visit, args, flags }) => visit?.tools ? visit.tools.dump(args, flags) : { ok: false, error: { kind: 'usage', say: 'Open a visit first' } },
  }],
} satisfies Plug;
