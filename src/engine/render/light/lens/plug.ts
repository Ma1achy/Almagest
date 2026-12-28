import type { Plug } from '../../../../session/plug/contract';

export default {
  id: 'light-lens',
  name: 'Gravitational lensing',
  ticket: 'light-lens',
  views: [
    { order: 56, id: 'length', label: 'Path length', sentence: 'Show the length along recorded lens segments in kilometres.' },
    { order: 57, id: 'turns', label: 'Turns', sentence: 'Show accumulated deflection in complete turns.' },
    { order: 58, id: 'lens-steps', label: 'Lens steps', sentence: 'Count integration steps for paths that escape.' },
    { order: 59, id: 'error', label: 'Lens error', sentence: 'Compare escaping directions with the finer CPU trace in radians.' },
    { order: 60, id: 'grid', label: 'Bent grid', sentence: 'Bend a distant angular grid through the scene’s lenses.', scale: ['Space', 'Line', 'Captured'] },
  ],
} satisfies Plug;
