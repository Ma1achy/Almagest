import type { Plug } from '../../../../session/plug/contract';

export default {
  id: 'light-lens',
  name: 'Gravitational lensing',
  ticket: 'light-lens',
  reads: ['gravity', 'lens'],
  jobs: async () => [(await import('./sky/jobs')).spaceMapJobs],
  gives: {
    lens: { from: ['gravity'], open: async take => (await import('../../../simulate/light/lens/face')).lensFace(take) },
  },
  verbs: [{
    name: 'lens-ray',
    words: 'X Y Z REACH ANGLE BUDGET', inputs: 'x:number y:number z:number reach:number:m angle:number:rad budget:number',
    example: 'lens-ray 0 0 1 1e24 0.01 64 --lens-origin 0,0,0', needs: 'gravity records along the ray',
    flags: { 'lens-origin': 'x,y,z in universe parsecs', 'lens-velocity': 'x,y,z in metres per second' },
    help: 'Trace a light ray from an origin. Read its source direction, frequency shift, clock rate from motion and path in metres.',
    answer: async ({ args, address, moment, flags, visit, take }) => (await import('./inspect')).lensAsked(
      { address: address ?? '', moment }, visit?.camera().place?.at, args, flags, take,
    ),
  }],
  views: [
    { order: 56, id: 'length', label: 'Path length', sentence: 'Show the length along recorded lens segments in kilometres.' },
    { order: 57, id: 'turns', label: 'Turns', sentence: 'Show accumulated deflection in complete turns.' },
    { order: 58, id: 'lens-steps', label: 'Lens steps', sentence: 'Count integration steps for paths that escape.' },
    { order: 59, id: 'error', label: 'Lens error', sentence: 'Compare escaping directions with the finer CPU trace in radians.' },
    { order: 60, id: 'grid', label: 'Bent grid', sentence: 'Bend a distant angular grid through the scene’s lenses.', scale: ['Space', 'Line', 'Captured'] },
  ],
} satisfies Plug;
