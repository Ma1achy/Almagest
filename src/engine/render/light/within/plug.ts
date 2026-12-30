import type { ToolPlug as Plug } from '../../../../session/plug/cards';

export default {
  id: 'light-within',
  name: 'Light inside materials',
  ticket: '287',
  reads: ['picture', 'light', 'substances', 'within'],
  gives: {
    within: {
      from: ['picture', 'light', 'substances'],
      open: async (take, universe) => (await import('./face')).withinFace(take, universe.seed),
    },
  },
  fields: { open: async () => [(await import('./field')).transportField] },
  views: [
    { id: 'diffuse', label: 'Diffuse light', sentence: 'Show only light scattered several times inside the surface.', flat: true },
    { id: 'radius', label: 'Diffusion radius', sentence: 'Read the spread in pixels for each band.', flat: true },
    { id: 'thickness', label: 'Thickness', sentence: 'Read the distance through the material in metres.', flat: true },
    { id: 'side', label: 'Surface side', sentence: 'Show front faces in red and rear faces in blue.', flat: true },
    { id: 'off', label: 'Local light', sentence: 'Compare the same light without lateral spread.', flat: true },
  ],
  verbs: [{
    name: 'light-within', calculates: true,
    words: 'why X Y Z CELL_M [ADDRESS]|slab THICKNESS_M PACKETS SUBSTANCE|views',
    inputs: 'action first? second? third? cellM?:number:m address?',
    actions: { why: [4, 5], slab: [3], views: [0, 0] },
    example: 'light-within slab 0.002 4096 marble',
    help: 'Read illumination on both sides and transport lengths by band, measure a slab in metres, or list diffusion views.',
    answer: async ask => (await import('./verb')).inspectWithin(ask),
  }],
  doctor: async ({ address, moment }, take) => {
    if (!address || !take) return { of: 'light-within', state: 'late', says: 'Choose a surface to inspect scattered light.' };
    const face = await take('within');
    const result = face.ok ? await face.value.of({ address, moment }) : face;
    if (!result.ok) return { of: 'light-within', state: 'late', says: (await import('../../../../universe/address/faces')).sayFault(result.error) };
    return { of: 'light-within', state: 'healthy', says: 'Surface and lighting inputs opened.', next: 'light-within why 1 0 0 1 ' + address };
  },
} satisfies Plug;
